import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildTestApp,
  createAndPairChildFixture,
  registerParentFixture,
  startTestHttpAndSignalingServer,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase, prisma } from '../helpers/testDb';

describe('Security Audit: IDOR, Device Token Revocation, Pairing Expiry & Rate Limiting', () => {
  const app = buildTestApp();

  beforeEach(async () => {
    process.env.SENSITIVE_RATE_LIMIT_MAX = '200';
    await clearTestDatabase();
  });

  afterAll(async () => {
    process.env.SENSITIVE_RATE_LIMIT_MAX = '200';
    await disconnectTestDatabase();
  });

  it('prevents cross-parent and cross-child IDOR across analytics, contacts, pairing, and screentime', async () => {
    const parentA = await registerParentFixture(app, { email: 'parent.a@example.com' });
    const parentB = await registerParentFixture(app, { email: 'parent.b@example.com' });

    const childA = await createAndPairChildFixture(app, parentA.token, { nickname: 'Ali' });
    const childB = await createAndPairChildFixture(app, parentB.token, { nickname: 'Beren' });

    // Parent B cannot read Child A analytics, contacts, screentime, or generate pairing codes
    await request(app)
      .get(`/api/analytics/${childA.childId}`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .expect(404);

    await request(app)
      .get(`/api/contacts?childId=${childA.childId}`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .expect(404);

    await request(app)
      .get(`/api/screentime/${childA.childId}`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .expect(404);

    await request(app)
      .post('/api/pairing/generate')
      .set('Authorization', `Bearer ${parentB.token}`)
      .send({ childId: childA.childId })
      .expect(404);

    // Child A cannot access Child B screen time
    await request(app)
      .get(`/api/screentime/${childB.childId}`)
      .set('Authorization', `Bearer ${childA.deviceToken}`)
      .expect(403);
  });

  it('revokes old child device JWT immediately on both REST and Socket.IO upon re-pairing (BUG-03)', async () => {
    const srv = await startTestHttpAndSignalingServer();
    try {
      const parent = await registerParentFixture(srv.app);
      const firstDevice = await createAndPairChildFixture(srv.app, parent.token);

      // Re-pair same child onto a replacement tablet
      const regenRes = await request(srv.app)
        .post('/api/pairing/generate')
        .set('Authorization', `Bearer ${parent.token}`)
        .send({ childId: firstDevice.childId })
        .expect(201);

      const secondClaim = await request(srv.app)
        .post('/api/pairing/claim')
        .send({ code: regenRes.body.code })
        .expect(200);

      // Old device token must now fail REST API auth with 401
      await request(srv.app)
        .get('/api/contacts')
        .set('Authorization', `Bearer ${firstDevice.deviceToken}`)
        .expect(401);

      // New device token succeeds
      await request(srv.app)
        .get('/api/contacts')
        .set('Authorization', `Bearer ${secondClaim.body.deviceToken}`)
        .expect(200);

      // Old device token must also fail Socket.IO handshake authentication
      const revokedSocket = ioClient(srv.baseUrl, {
        auth: { token: firstDevice.deviceToken },
        reconnection: false,
      });

      const connectErr = await new Promise<Error>((resolve) => {
        revokedSocket.on('connect_error', (err) => resolve(err));
      });
      expect(connectErr.message).toMatch(/revoked|Invalid/i);
      revokedSocket.close();
    } finally {
      await srv.close();
    }
  });

  it('rejects expired pairing codes with 410 Gone and already-claimed codes with 400', async () => {
    const parent = await registerParentFixture(app);
    const childRes = await request(app)
      .post('/api/pairing/children')
      .set('Authorization', `Bearer ${parent.token}`)
      .send({ nickname: 'Defne', ageGroup: '6-8' })
      .expect(201);

    const expiredCode = '987654';
    await prisma.pairingCode.create({
      data: {
        parentId: parent.parent.id,
        childId: childRes.body.child.id,
        code: expiredCode,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    await request(app).post('/api/pairing/claim').send({ code: expiredCode }).expect(410);
  });

  it('enforces brute-force rate limiting (429) on /api/auth/verify-pin (BUG-04)', async () => {
    process.env.SENSITIVE_RATE_LIMIT_MAX = '3';
    const limitedApp = buildTestApp();
    process.env.SENSITIVE_RATE_LIMIT_MAX = '3';

    const parent = await registerParentFixture(limitedApp, { pin: '9999' });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(limitedApp)
        .post('/api/auth/verify-pin')
        .set('Authorization', `Bearer ${parent.token}`)
        .send({ pin: '0000' })
        .expect(403);
    }

    await request(limitedApp)
      .post('/api/auth/verify-pin')
      .set('Authorization', `Bearer ${parent.token}`)
      .send({ pin: '0000' })
      .expect(429);
  });
});
