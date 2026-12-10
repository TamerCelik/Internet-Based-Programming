import request from 'supertest';
import { io as ioClient, Socket } from 'socket.io-client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAndPairChildFixture,
  registerParentFixture,
  startTestHttpAndSignalingServer,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase } from '../helpers/testDb';

function connectClient(baseUrl: string, token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioClient(baseUrl, { auth: { token }, reconnection: false });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

describe('TÜBİTAK 2209-A Performance Benchmark: WebRTC Call Setup < 2000 ms', () => {
  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('completes 10 full WebRTC signaling handshakes (initiate -> accept -> SDP offer/answer -> ICE) well under 2000 ms', async () => {
    const srv = await startTestHttpAndSignalingServer();
    const sockets: Socket[] = [];

    try {
      const parent = await registerParentFixture(srv.app, { displayName: 'Performans Ebeveyn' });
      const child = await createAndPairChildFixture(srv.app, parent.token, { nickname: 'Kerem' });

      const parentSocket = await connectClient(srv.baseUrl, parent.token);
      const childSocket = await connectClient(srv.baseUrl, child.deviceToken);
      sockets.push(parentSocket, childSocket);

      const samplesMs: number[] = [];
      const iterations = 10;

      for (let i = 0; i < iterations; i += 1) {
        const t0 = performance.now();

        const handshakeDone = new Promise<number>((resolve) => {
          parentSocket.once('call:incoming', (incoming: { callId: string; childId: string }) => {
            const acceptMs = Math.max(1, Math.round(performance.now() - t0));
            parentSocket.emit('call:accept', {
              callId: incoming.callId,
              childId: incoming.childId,
              setupDurationMs: acceptMs,
            });
          });

          childSocket.once('call:accepted', (accepted: { callId: string }) => {
            childSocket.emit('webrtc:offer', {
              targetRole: 'parent',
              targetId: parent.parent.id,
              callId: accepted.callId,
              sdp: { type: 'offer', sdp: 'v=0-mock-sdp-offer' },
            });
          });

          parentSocket.once('webrtc:offer', (offer: { callId?: string }) => {
            parentSocket.emit('webrtc:answer', {
              targetRole: 'child',
              targetId: child.childId,
              callId: offer.callId,
              sdp: { type: 'answer', sdp: 'v=0-mock-sdp-answer' },
            });
          });

          childSocket.once('webrtc:answer', (ans: { callId?: string }) => {
            childSocket.emit('webrtc:ice-candidate', {
              targetRole: 'parent',
              targetId: parent.parent.id,
              candidate: { candidate: 'candidate:1 1 UDP 2122252543 127.0.0.1 54321 typ host' },
            });
            parentSocket.once('webrtc:ice-candidate', () => {
              const totalMs = Math.max(1, Math.round(performance.now() - t0));
              childSocket.emit('call:end', {
                callId: ans.callId,
                targetRole: 'parent',
                targetId: parent.parent.id,
              });
              resolve(totalMs);
            });
          });
        });

        childSocket.emit('call:initiate', { targetParentId: parent.parent.id });
        const elapsedMs = await handshakeDone;
        samplesMs.push(elapsedMs);
      }

      const sorted = [...samplesMs].sort((a, b) => a - b);
      const avgMs = Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length);
      const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
      const maxMs = sorted[sorted.length - 1];

      console.log(
        `[WebRTC Setup Benchmark] runs=${iterations} min=${sorted[0]}ms avg=${avgMs}ms p95=${p95Ms}ms max=${maxMs}ms (target < 2000ms)`
      );

      expect(avgMs).toBeLessThan(2000);
      expect(p95Ms).toBeLessThan(2000);
      expect(maxMs).toBeLessThan(2000);

      // Verify Smart Wait Mode trigger latency when parent sets busy
      await new Promise<void>((resolve) => {
        parentSocket.emit('parent:set-busy', { isBusy: true }, () => resolve());
      });

      const tBusy = performance.now();
      const busyEvent = await new Promise<{ smartWaitMode: boolean }>((resolve) => {
        childSocket.once('call:busy', resolve);
        childSocket.emit('call:initiate', { targetParentId: parent.parent.id });
      });
      expect(busyEvent.smartWaitMode).toBe(true);
      expect(performance.now() - tBusy).toBeLessThan(2000);

      // Verify persisted avgCallSetupMs in analytics API is also < 2000ms
      const analyticsRes = await request(srv.app)
        .get(`/api/analytics/${child.childId}`)
        .set('Authorization', `Bearer ${parent.token}`)
        .expect(200);
      expect(analyticsRes.body.summary.avgCallSetupMs).toBeLessThan(2000);
    } finally {
      for (const s of sockets) s.close();
      await srv.close();
    }
  });
});
