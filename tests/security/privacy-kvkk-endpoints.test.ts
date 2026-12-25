import request from 'supertest';
import { CallStatus } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildTestApp,
  createAndPairChildFixture,
  registerParentFixture,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase, prisma } from '../helpers/testDb';

describe('PR #11 Security & KVKK Audit: /api/privacy Endpoints', () => {
  const app = buildTestApp();

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('returns KVKK transparency summary with minimum metadata counts and zero secret/media leaks', async () => {
    const parent = await registerParentFixture(app, {
      email: 'kvkk.anne@example.com',
      displayName: 'KVKK Anne',
    });
    const child = await createAndPairChildFixture(app, parent.token, { nickname: 'Lina' });

    await request(app)
      .post('/api/adaptive/submit')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ category: 'ATTENTION', isCorrect: true, reactionTimeMs: 2400 })
      .expect(201);

    await prisma.callLog.create({
      data: {
        childId: child.childId,
        parentId: parent.parent.id,
        status: CallStatus.COMPLETED,
        setupDurationMs: 520,
      },
    });

    const summaryRes = await request(app)
      .get('/api/privacy/summary')
      .set('Authorization', `Bearer ${parent.token}`)
      .expect(200);

    expect(summaryRes.body.kvkkCompliance.mediaRecordingEnabled).toBe(false);
    expect(summaryRes.body.kvkkCompliance.thirdPartyAdOrTrackerSdks).toBe(false);
    expect(summaryRes.body.kvkkCompliance.consentRecordedAt).toBeTruthy();

    expect(summaryRes.body.storedDataSummary.childrenCount).toBe(1);
    const childSummary = summaryRes.body.storedDataSummary.children[0];
    expect(childSummary.nickname).toBe('Lina');
    expect(childSummary.isDevicePaired).toBe(true);
    expect(childSummary.gameSessionCount).toBe(1);
    expect(childSummary.callMetadataCount).toBe(1);
    expect(childSummary.approvedContactsCount).toBe(1);

    const rawJson = JSON.stringify(summaryRes.body);
    expect(rawJson).not.toContain('passwordHash');
    expect(rawJson).not.toContain('pinHash');
    expect(rawJson).not.toContain('deviceTokenHash');
  });

  it('rejects unauthenticated and child-token requests to /api/privacy endpoints (RBAC)', async () => {
    const parent = await registerParentFixture(app);
    const child = await createAndPairChildFixture(app, parent.token);

    // Unauthenticated
    await request(app).get('/api/privacy/summary').expect(401);
    await request(app)
      .delete(`/api/privacy/children/${child.childId}/history`)
      .send({ pin: '1234' })
      .expect(401);

    // Child device token must be blocked from parent-only privacy endpoints
    await request(app)
      .get('/api/privacy/summary')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(401);

    await request(app)
      .delete(`/api/privacy/children/${child.childId}/history`)
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ pin: '1234' })
      .expect(401);

    await request(app)
      .post(`/api/privacy/children/${child.childId}/revoke-device`)
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(401);
  });

  it('enforces PIN and clears game/call history while preserving child profile and approved contacts', async () => {
    const parent = await registerParentFixture(app, { pin: '4567' });
    const child = await createAndPairChildFixture(app, parent.token, { nickname: 'Emir' });

    await request(app)
      .post('/api/adaptive/submit')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ category: 'MEMORY', isCorrect: true, reactionTimeMs: 2100 })
      .expect(201);

    await prisma.callLog.create({
      data: {
        childId: child.childId,
        parentId: parent.parent.id,
        status: CallStatus.COMPLETED,
        setupDurationMs: 410,
      },
    });

    // Wrong PIN -> 403
    await request(app)
      .delete(`/api/privacy/children/${child.childId}/history`)
      .set('Authorization', `Bearer ${parent.token}`)
      .send({ pin: '0000' })
      .expect(403);

    // Correct PIN -> 200 and history cleared
    const clearRes = await request(app)
      .delete(`/api/privacy/children/${child.childId}/history`)
      .set('Authorization', `Bearer ${parent.token}`)
      .send({ pin: '4567' })
      .expect(200);

    expect(clearRes.body.cleared).toBe(true);
    expect(clearRes.body.deletedGameSessions).toBe(1);
    expect(clearRes.body.deletedCallLogs).toBe(1);

    // Child profile and approved contacts remain intact while history counts are 0
    const afterSummary = await request(app)
      .get('/api/privacy/summary')
      .set('Authorization', `Bearer ${parent.token}`)
      .expect(200);

    const c = afterSummary.body.storedDataSummary.children[0];
    expect(c.nickname).toBe('Emir');
    expect(c.gameSessionCount).toBe(0);
    expect(c.callMetadataCount).toBe(0);
    expect(c.approvedContactsCount).toBe(1);
  });

  it('blocks cross-parent IDOR deletion and immediately revokes child device token via /revoke-device', async () => {
    const parentA = await registerParentFixture(app, { email: 'a@example.com', pin: '1111' });
    const parentB = await registerParentFixture(app, { email: 'b@example.com', pin: '2222' });
    const childA = await createAndPairChildFixture(app, parentA.token, { nickname: 'Mira' });

    await request(app)
      .post('/api/adaptive/submit')
      .set('Authorization', `Bearer ${childA.deviceToken}`)
      .send({ category: 'LOGIC', isCorrect: true, reactionTimeMs: 3000 })
      .expect(201);

    // Parent B attempts IDOR deletion on Child A -> 404 and Child A data stays untouched
    await request(app)
      .delete(`/api/privacy/children/${childA.childId}/history`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .send({ pin: '2222' })
      .expect(404);

    const summaryA = await request(app)
      .get('/api/privacy/summary')
      .set('Authorization', `Bearer ${parentA.token}`)
      .expect(200);
    expect(summaryA.body.storedDataSummary.children[0].gameSessionCount).toBe(1);

    // Parent B cannot revoke Child A's device
    await request(app)
      .post(`/api/privacy/children/${childA.childId}/revoke-device`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .expect(404);

    // Parent A revokes Child A's device -> old deviceToken fails immediately with 401
    const revokeRes = await request(app)
      .post(`/api/privacy/children/${childA.childId}/revoke-device`)
      .set('Authorization', `Bearer ${parentA.token}`)
      .expect(200);
    expect(revokeRes.body.revoked).toBe(true);

    await request(app)
      .get('/api/contacts')
      .set('Authorization', `Bearer ${childA.deviceToken}`)
      .expect(401);
  });
});
