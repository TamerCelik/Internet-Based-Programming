import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { io as ioClient, Socket } from 'socket.io-client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildTestApp,
  createAndPairChildFixture,
  registerParentFixture,
  startTestHttpAndSignalingServer,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase } from '../helpers/testDb';

function connectAuthenticatedSocket(baseUrl: string, token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, {
      auth: { token },
      reconnection: false,
    });
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', (err) => reject(err));
  });
}

describe('WebRTC Signaling ACL Guards & KVKK Data Minimization Audit', () => {
  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('blocks unapproved stranger accounts from initiating calls, hijacking CallLogs, or injecting WebRTC SDP/ICE (BUG-01 & BUG-02)', async () => {
    const srv = await startTestHttpAndSignalingServer();
    const sockets: Socket[] = [];

    try {
      const mother = await registerParentFixture(srv.app, { email: 'mom@example.com' });
      const stranger = await registerParentFixture(srv.app, { email: 'stranger@example.com' });
      const child = await createAndPairChildFixture(srv.app, mother.token, { nickname: 'Ada' });

      const motherSocket = await connectAuthenticatedSocket(srv.baseUrl, mother.token);
      const strangerSocket = await connectAuthenticatedSocket(srv.baseUrl, stranger.token);
      const childSocket = await connectAuthenticatedSocket(srv.baseUrl, child.deviceToken);
      sockets.push(motherSocket, strangerSocket, childSocket);

      // 1. Child cannot call unapproved stranger
      const unapprovedCallAck = await new Promise<Record<string, unknown>>((resolve) => {
        childSocket.emit('call:initiate', { targetParentId: stranger.parent.id }, resolve);
      });
      expect(unapprovedCallAck.error).toMatch(/not approved/i);

      // 2. Stranger cannot inject WebRTC SDP offer into Child's room
      let hijackedOfferReceived = false;
      childSocket.on('webrtc:offer', () => {
        hijackedOfferReceived = true;
      });

      const spoofOfferAck = await new Promise<Record<string, unknown>>((resolve) => {
        strangerSocket.emit(
          'webrtc:offer',
          {
            targetRole: 'child',
            targetId: child.childId,
            sdp: { type: 'offer', sdp: 'malicious-sdp' },
          },
          resolve
        );
      });
      expect(spoofOfferAck.error).toMatch(/Forbidden/i);
      expect(hijackedOfferReceived).toBe(false);

      // 3. Legitimate call starts between Child and Mother -> Stranger cannot accept or terminate it (Anti-IDOR)
      const legitCallAck = await new Promise<Record<string, unknown>>((resolve) => {
        childSocket.emit('call:initiate', { targetParentId: mother.parent.id }, resolve);
      });
      expect(legitCallAck.status).toBe('RINGING');
      const callId = legitCallAck.callId as string;

      const hijackAcceptAck = await new Promise<Record<string, unknown>>((resolve) => {
        strangerSocket.emit(
          'call:accept',
          { callId, childId: child.childId, setupDurationMs: 100 },
          resolve
        );
      });
      expect(hijackAcceptAck.error).toMatch(/unauthorized|not found/i);

      const hijackEndAck = await new Promise<Record<string, unknown>>((resolve) => {
        strangerSocket.emit(
          'call:end',
          { callId, targetRole: 'child', targetId: child.childId },
          resolve
        );
      });
      expect(hijackEndAck.error).toMatch(/Unauthorized/i);
    } finally {
      for (const s of sockets) s.close();
      await srv.close();
    }
  });

  it('verifies KVKK data minimization: no passwordHash/pinHash/deviceTokenHash leaks and zero media/PII columns in schema', async () => {
    const app = buildTestApp();
    const parent = await registerParentFixture(app);
    const child = await createAndPairChildFixture(app, parent.token);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${parent.token}`)
      .expect(200);

    const serializedParent = JSON.stringify(meRes.body);
    expect(serializedParent).not.toContain('passwordHash');
    expect(serializedParent).not.toContain('pinHash');

    const analyticsRes = await request(app)
      .get(`/api/analytics/${child.childId}`)
      .set('Authorization', `Bearer ${parent.token}`)
      .expect(200);
    expect(JSON.stringify(analyticsRes.body.child)).not.toContain('deviceTokenHash');

    // Inspect Prisma schema directly to guarantee no audio/video/recording/national-ID columns exist
    const schemaPath = path.resolve(__dirname, '../../backend/prisma/schema.prisma');
    const schemaSource = fs.readFileSync(schemaPath, 'utf8');
    const forbiddenColumns = [
      'recordingUrl',
      'audioBlob',
      'videoBlob',
      'tcKimlik',
      'phoneNumber',
      'birthDate',
      'gpsLocation',
    ];
    for (const forbidden of forbiddenColumns) {
      expect(schemaSource).not.toContain(forbidden);
    }
  });
});
