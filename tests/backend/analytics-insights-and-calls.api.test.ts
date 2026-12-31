import request from 'supertest';
import { CallStatus, GameCategory } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildTestApp,
  createAndPairChildFixture,
  registerParentFixture,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase, prisma } from '../helpers/testDb';

describe('PR #17 API & Security Suite: Analytics Insights, KVKK Export & Call SLA Metrics', () => {
  const app = buildTestApp();

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('computes recommendations and reactionTimeImprovementPct while enforcing IDOR and RBAC', async () => {
    const parentA = await registerParentFixture(app, { email: 'rec.a@example.com' });
    const parentB = await registerParentFixture(app, { email: 'rec.b@example.com' });
    const childA = await createAndPairChildFixture(app, parentA.token, { nickname: 'Yaman' });

    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const today = new Date();

    // Multi-day, multi-category sessions: MEMORY 100% (strongest), ATTENTION 50%, reaction improves 5000 -> 2500 (+50%)
    await prisma.gameSession.createMany({
      data: [
        {
          childId: childA.childId,
          category: GameCategory.MEMORY,
          difficultyLevel: 2,
          isCorrect: true,
          reactionTimeMs: 5000,
          createdAt: twoDaysAgo,
        },
        {
          childId: childA.childId,
          category: GameCategory.ATTENTION,
          difficultyLevel: 2,
          isCorrect: true,
          reactionTimeMs: 3000,
          createdAt: today,
        },
        {
          childId: childA.childId,
          category: GameCategory.ATTENTION,
          difficultyLevel: 2,
          isCorrect: false,
          reactionTimeMs: 2000,
          createdAt: today,
        },
      ],
    });

    const recRes = await request(app)
      .get(`/api/analytics/${childA.childId}/recommendations`)
      .set('Authorization', `Bearer ${parentA.token}`)
      .expect(200);

    expect(recRes.body.childId).toBe(childA.childId);
    expect(recRes.body.strongestCategory).toBe('MEMORY');
    expect(['LOGIC', 'LANGUAGE', 'ATTENTION']).toContain(recRes.body.focusCategory);
    expect(recRes.body.reactionTimeImprovementPct).toBe(50);
    expect(typeof recRes.body.pedagogicalTip).toBe('string');
    expect(recRes.body.pedagogicalTip.length).toBeGreaterThan(10);

    // Cross-parent IDOR -> 404; Child token RBAC -> 401
    await request(app)
      .get(`/api/analytics/${childA.childId}/recommendations`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .expect(404);

    await request(app)
      .get(`/api/analytics/${childA.childId}/recommendations`)
      .set('Authorization', `Bearer ${childA.deviceToken}`)
      .expect(401);
  });

  it('exports strictly anonymized KVKK pilot data without PII or secret leaks and blocks IDOR', async () => {
    const parentA = await registerParentFixture(app, {
      email: 'pilot.secret.parent@example.com',
      displayName: 'Gizli Ebeveyn',
    });
    const parentB = await registerParentFixture(app, { email: 'stranger.export@example.com' });
    const childA = await createAndPairChildFixture(app, parentA.token, {
      nickname: 'OzelTakmaAd',
    });

    await prisma.gameSession.create({
      data: {
        childId: childA.childId,
        category: GameCategory.LOGIC,
        difficultyLevel: 3,
        isCorrect: true,
        reactionTimeMs: 2800,
      },
    });

    await prisma.callLog.create({
      data: {
        childId: childA.childId,
        parentId: parentA.parent.id,
        status: CallStatus.COMPLETED,
        setupDurationMs: 740,
      },
    });

    const exportRes = await request(app)
      .get(`/api/analytics/${childA.childId}/export`)
      .set('Authorization', `Bearer ${parentA.token}`)
      .expect(200);

    expect(exportRes.body.participantHash).toMatch(/^[a-f0-9]{12}$/);
    expect(exportRes.body.kvkkNotice).toMatch(/no PII/i);
    expect(exportRes.body.ageGroup).toBe('6-8');
    expect(exportRes.body.gameSessions).toHaveLength(1);
    expect(exportRes.body.callMetrics).toHaveLength(1);

    // Zero PII / secret leaks in raw serialized response
    const serialized = JSON.stringify(exportRes.body);
    expect(serialized).not.toContain('OzelTakmaAd');
    expect(serialized).not.toContain('pilot.secret.parent@example.com');
    expect(serialized).not.toContain(childA.childId);
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('pinHash');
    expect(serialized).not.toContain('deviceTokenHash');

    // Cross-parent IDOR -> 404
    await request(app)
      .get(`/api/analytics/${childA.childId}/export`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .expect(404);
  });

  it('lists call logs with integer limit and computes <2000ms SLA metrics while blocking IDOR/RBAC', async () => {
    const parentA = await registerParentFixture(app, { email: 'calls.a@example.com' });
    const parentB = await registerParentFixture(app, { email: 'calls.b@example.com' });
    const childA = await createAndPairChildFixture(app, parentA.token);

    const now = Date.now();
    await prisma.callLog.createMany({
      data: [
        {
          childId: childA.childId,
          parentId: parentA.parent.id,
          status: CallStatus.COMPLETED,
          setupDurationMs: 900,
          startedAt: new Date(now - 3000),
        },
        {
          childId: childA.childId,
          parentId: parentA.parent.id,
          status: CallStatus.COMPLETED,
          setupDurationMs: 2500,
          startedAt: new Date(now - 2000),
        },
        {
          childId: childA.childId,
          parentId: parentA.parent.id,
          status: CallStatus.BUSY,
          setupDurationMs: null,
          startedAt: new Date(now - 1000),
        },
      ],
    });

    const fullRes = await request(app)
      .get(`/api/calls/${childA.childId}?limit=10`)
      .set('Authorization', `Bearer ${parentA.token}`)
      .expect(200);

    expect(fullRes.body.logs).toHaveLength(3);
    expect(fullRes.body.metrics.completedCount).toBe(2);
    expect(fullRes.body.metrics.smartWaitTriggeredCount).toBe(1);
    expect(fullRes.body.metrics.underTwoSecRatePct).toBe(50);
    expect(fullRes.body.metrics.slaTargetMs).toBe(2000);

    // Limit = 2 returns only 2 latest logs
    const limitedRes = await request(app)
      .get(`/api/calls/${childA.childId}?limit=2`)
      .set('Authorization', `Bearer ${parentA.token}`)
      .expect(200);
    expect(limitedRes.body.logs).toHaveLength(2);

    // Cross-parent IDOR -> 404; Child token RBAC -> 401
    await request(app)
      .get(`/api/calls/${childA.childId}`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .expect(404);

    await request(app)
      .get(`/api/calls/${childA.childId}`)
      .set('Authorization', `Bearer ${childA.deviceToken}`)
      .expect(401);
  });

  it('records setupDurationMs for authorized participants, blocks stranger IDOR (403), and validates Zod bounds (400)', async () => {
    const parentA = await registerParentFixture(app, { email: 'sla.a@example.com' });
    const parentB = await registerParentFixture(app, { email: 'sla.b@example.com' });
    const childA = await createAndPairChildFixture(app, parentA.token);
    const childB = await createAndPairChildFixture(app, parentB.token);

    const callLog = await prisma.callLog.create({
      data: {
        childId: childA.childId,
        parentId: parentA.parent.id,
        status: CallStatus.INITIATED,
      },
    });

    // Authorized child records < 2000ms -> meetsSlaTarget: true
    const fastRes = await request(app)
      .patch(`/api/calls/${callLog.id}/setup-metrics`)
      .set('Authorization', `Bearer ${childA.deviceToken}`)
      .send({ setupDurationMs: 1150 })
      .expect(200);
    expect(fastRes.body.meetsSlaTarget).toBe(true);
    expect(fastRes.body.callLog.setupDurationMs).toBe(1150);

    // Authorized parent records >= 2000ms -> meetsSlaTarget: false
    const slowRes = await request(app)
      .patch(`/api/calls/${callLog.id}/setup-metrics`)
      .set('Authorization', `Bearer ${parentA.token}`)
      .send({ setupDurationMs: 2400 })
      .expect(200);
    expect(slowRes.body.meetsSlaTarget).toBe(false);

    // Stranger parent & stranger child IDOR attempts -> 403
    await request(app)
      .patch(`/api/calls/${callLog.id}/setup-metrics`)
      .set('Authorization', `Bearer ${parentB.token}`)
      .send({ setupDurationMs: 500 })
      .expect(403);

    await request(app)
      .patch(`/api/calls/${callLog.id}/setup-metrics`)
      .set('Authorization', `Bearer ${childB.deviceToken}`)
      .send({ setupDurationMs: 500 })
      .expect(403);

    // Zod validation boundaries -> 400
    for (const invalidValue of [0, -5, 60001, 'fast']) {
      await request(app)
        .patch(`/api/calls/${callLog.id}/setup-metrics`)
        .set('Authorization', `Bearer ${parentA.token}`)
        .send({ setupDurationMs: invalidValue })
        .expect(400);
    }
  });
});
