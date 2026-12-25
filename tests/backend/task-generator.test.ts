import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  generateAdaptiveTask,
  generateSmartWaitMiniTask,
  TaskCategory,
} from '../../backend/src/modules/adaptive/task.generator';
import {
  buildTestApp,
  createAndPairChildFixture,
  registerParentFixture,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase } from '../helpers/testDb';

describe('PR #11 Adaptive Task Generator Unit & API Integration Suite', () => {
  const app = buildTestApp();
  const allCategories: TaskCategory[] = ['ATTENTION', 'MEMORY', 'LOGIC', 'LANGUAGE'];

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('generates valid playable task payloads for all 4 categories across difficulty levels 1..5', () => {
    for (const category of allCategories) {
      for (let level = 1; level <= 5; level += 1) {
        const task = generateAdaptiveTask(category, level);
        expect(task.taskId).toBeTruthy();
        expect(task.category).toBe(category);
        expect(task.difficultyLevel).toBe(level);
        expect(task.prompt.length).toBeGreaterThan(5);
        expect(task.timeLimitSec).toBeGreaterThanOrEqual(15);

        if (task.payload.type === 'ODD_ONE_OUT') {
          expect(task.payload.options).toHaveLength(Math.min(8, 3 + level));
          expect(task.payload.options.some((o) => o.id === task.payload.correctOptionId)).toBe(true);
        } else if (task.payload.type === 'MEMORY_PAIRS') {
          const expectedPairs = Math.min(6, 1 + level);
          expect(task.payload.pairCount).toBe(expectedPairs);
          expect(task.payload.cards).toHaveLength(expectedPairs * 2);
        } else if (task.payload.type === 'PATTERN_SEQUENCE') {
          expect(task.payload.sequence.length).toBe(level >= 3 ? 5 : 3);
          expect(task.payload.options.some((o) => o.id === task.payload.correctOptionId)).toBe(true);
        } else if (task.payload.type === 'WORD_PICTURE_MATCH') {
          expect(task.payload.spokenWord.length).toBeGreaterThan(1);
          expect(task.payload.options).toHaveLength(Math.min(6, 2 + level));
          expect(task.payload.options.some((o) => o.id === task.payload.correctOptionId)).toBe(true);
        }
      }
    }
  });

  it('scales complexity monotonically with difficulty and clamps out-of-range levels safely', () => {
    const lowAttention = generateAdaptiveTask('ATTENTION', -4);
    const highAttention = generateAdaptiveTask('ATTENTION', 42);
    expect(lowAttention.difficultyLevel).toBe(1);
    expect(highAttention.difficultyLevel).toBe(5);

    if (
      lowAttention.payload.type === 'ODD_ONE_OUT' &&
      highAttention.payload.type === 'ODD_ONE_OUT'
    ) {
      expect(highAttention.payload.options.length).toBeGreaterThan(
        lowAttention.payload.options.length
      );
    }

    const lowMem = generateAdaptiveTask('MEMORY', 1);
    const highMem = generateAdaptiveTask('MEMORY', 5);
    if (lowMem.payload.type === 'MEMORY_PAIRS' && highMem.payload.type === 'MEMORY_PAIRS') {
      expect(highMem.payload.pairCount).toBeGreaterThan(lowMem.payload.pairCount);
    }

    // Smart-wait mini tasks clamp difficulty to <= 3 for low-stress engagement
    for (let i = 0; i < 6; i += 1) {
      const mini = generateSmartWaitMiniTask(5);
      expect(mini.difficultyLevel).toBeLessThanOrEqual(3);
      expect(mini.difficultyLevel).toBeGreaterThanOrEqual(1);
      expect(['ATTENTION', 'MEMORY', 'LANGUAGE']).toContain(mini.category);
    }
  });

  it('serves playable tasks via GET /api/adaptive/next-task and /smart-wait-task for authorized users', async () => {
    const parent = await registerParentFixture(app);
    const child = await createAndPairChildFixture(app, parent.token);

    // Child fetches next-task
    const nextChildRes = await request(app)
      .get('/api/adaptive/next-task?category=LOGIC')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(200);
    expect(nextChildRes.body.task.category).toBe('LOGIC');
    expect(nextChildRes.body.task.payload.type).toBe('PATTERN_SEQUENCE');

    // Parent fetches next-task with childId query param
    const nextParentRes = await request(app)
      .get(`/api/adaptive/next-task?category=LANGUAGE&childId=${child.childId}`)
      .set('Authorization', `Bearer ${parent.token}`)
      .expect(200);
    expect(nextParentRes.body.task.payload.type).toBe('WORD_PICTURE_MATCH');

    // Child fetches smart-wait-task
    const smartWaitRes = await request(app)
      .get('/api/adaptive/smart-wait-task')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(200);
    expect(smartWaitRes.body.smartWaitMode).toBe(true);
    expect(smartWaitRes.body.task.taskId).toBeTruthy();
    expect(smartWaitRes.body.task.difficultyLevel).toBeLessThanOrEqual(3);
  });

  it('rejects unauthorized requests and invalid category parameters on adaptive task endpoints', async () => {
    const parent = await registerParentFixture(app);
    const child = await createAndPairChildFixture(app, parent.token);

    await request(app).get('/api/adaptive/next-task').expect(401);
    await request(app).get('/api/adaptive/smart-wait-task').expect(401);

    await request(app)
      .get('/api/adaptive/next-task?category=INVALID_CATEGORY')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(400);

    // Parent without childId query parameter -> 400
    await request(app)
      .get('/api/adaptive/smart-wait-task')
      .set('Authorization', `Bearer ${parent.token}`)
      .expect(400);
  });
});
