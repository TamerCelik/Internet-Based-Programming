import request from 'supertest';
import { CallStatus } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildTestApp,
  createAndPairChildFixture,
  registerParentFixture,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase, prisma } from '../helpers/testDb';

describe('Contacts, Adaptive Engine API, Positive ScreenTime & Parent Analytics', () => {
  const app = buildTestApp();

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('manages approved contacts for child one-tap kiosk and soft-deletes removed contacts', async () => {
    const mother = await registerParentFixture(app, {
      email: 'mother@example.com',
      displayName: 'Anne',
    });
    const father = await registerParentFixture(app, {
      email: 'father@example.com',
      displayName: 'Baba',
    });
    const child = await createAndPairChildFixture(app, mother.token, { nickname: 'Can' });

    // Add father as approved contact
    const addRes = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${mother.token}`)
      .send({
        childId: child.childId,
        targetParentEmail: father.parent.email,
        displayName: 'Canım Babam',
      })
      .expect(201);

    const fatherContactId = addRes.body.contact.id;

    // Child fetches approved contacts using deviceToken
    const listChildRes = await request(app)
      .get('/api/contacts')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(200);
    expect(listChildRes.body.contacts).toHaveLength(2);

    // Mother soft-deletes father contact
    await request(app)
      .delete(`/api/contacts/${fatherContactId}`)
      .set('Authorization', `Bearer ${mother.token}`)
      .expect(200, { deleted: true });

    const afterDeleteRes = await request(app)
      .get(`/api/contacts?childId=${child.childId}`)
      .set('Authorization', `Bearer ${mother.token}`)
      .expect(200);
    expect(afterDeleteRes.body.contacts).toHaveLength(1);
  });

  it('serves adaptive tasks, adjusts difficulty via /api/adaptive/submit, and tracks analytics', async () => {
    const parent = await registerParentFixture(app);
    const child = await createAndPairChildFixture(app, parent.token);

    const nextTaskRes = await request(app)
      .get('/api/adaptive/next-task?category=MEMORY')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(200);
    expect(nextTaskRes.body.task.category).toBe('MEMORY');
    expect(nextTaskRes.body.task.difficultyLevel).toBe(1);

    // Two fast correct answers -> difficulty rises 1 -> 2
    await request(app)
      .post('/api/adaptive/submit')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ category: 'MEMORY', isCorrect: true, reactionTimeMs: 2500 })
      .expect(201);

    const secondSubmit = await request(app)
      .post('/api/adaptive/submit')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ category: 'MEMORY', isCorrect: true, reactionTimeMs: 2700 })
      .expect(201);

    expect(secondSubmit.body.adaptive.adjustment).toBe('UP');
    expect(secondSubmit.body.child.currentDifficultyLevel).toBe(2);

    // Record a sample completed CallLog (< 2000ms) to verify analytics aggregation
    await prisma.callLog.create({
      data: {
        childId: child.childId,
        parentId: parent.parent.id,
        status: CallStatus.COMPLETED,
        setupDurationMs: 640,
      },
    });

    const analyticsRes = await request(app)
      .get(`/api/analytics/${child.childId}`)
      .set('Authorization', `Bearer ${parent.token}`)
      .expect(200);

    expect(analyticsRes.body.summary.totalTasksLast14Days).toBe(2);
    expect(analyticsRes.body.summary.accuracyRate).toBe(100);
    expect(analyticsRes.body.summary.avgCallSetupMs).toBe(640);
    expect(analyticsRes.body.categoryStats.MEMORY.total).toBe(2);
    expect(analyticsRes.body.developmentCurve.length).toBeGreaterThanOrEqual(1);
  });

  it('enforces daily screen time, triggers positive transition, and caps daily bonus at +15 min', async () => {
    const parent = await registerParentFixture(app);
    const child = await createAndPairChildFixture(app, parent.token, {
      dailyLimitMinutes: 20,
    });

    // Update limit to 15 min
    await request(app)
      .patch(`/api/screentime/${child.childId}/limit`)
      .set('Authorization', `Bearer ${parent.token}`)
      .send({ dailyLimitMinutes: 15 })
      .expect(200);

    // Child uses 15 min -> remaining = 0 -> needsPositiveTransition = true
    const usageRes = await request(app)
      .post(`/api/screentime/${child.childId}/usage`)
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ minutesUsed: 15 })
      .expect(200);
    expect(usageRes.body.remainingMinutes).toBe(0);
    expect(usageRes.body.needsPositiveTransition).toBe(true);

    // Child completes positive mini-task 3 times (+5 min each = +15 min max)
    for (let i = 1; i <= 3; i += 1) {
      const bonusRes = await request(app)
        .post(`/api/screentime/${child.childId}/bonus`)
        .set('Authorization', `Bearer ${child.deviceToken}`)
        .send({ bonusMinutes: 5 })
        .expect(200);
      expect(bonusRes.body.grantedMinutes).toBe(5);
    }

    // 4th bonus request exceeds +15 min daily cap -> 400
    await request(app)
      .post(`/api/screentime/${child.childId}/bonus`)
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ bonusMinutes: 5 })
      .expect(400);
  });
});
