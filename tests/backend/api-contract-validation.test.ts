import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildTestApp,
  createAndPairChildFixture,
  registerParentFixture,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase } from '../helpers/testDb';

describe('API Contract Validation, Role Enforcement & Security Headers', () => {
  const app = buildTestApp();

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('sets Helmet hardening headers and returns JSON 404 on unknown routes', async () => {
    const res = await request(app).get('/api/non-existent-route').expect(404);
    expect(res.body.error).toBe('Endpoint not found');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeTruthy();
  });

  it('rejects malformed payloads with structured 400 Zod validation errors', async () => {
    // Weak password & invalid 3-digit PIN
    const badRegister = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'bad@example.com',
        password: '123',
        pin: '123',
        displayName: 'A',
        kvkkConsent: true,
      })
      .expect(400);
    expect(badRegister.body.error).toBe('Validation error');
    expect(Array.isArray(badRegister.body.details)).toBe(true);

    const parent = await registerParentFixture(app);
    const child = await createAndPairChildFixture(app, parent.token);

    // Invalid category on next-task
    await request(app)
      .get('/api/adaptive/next-task?category=UNKNOWN_CAT')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(400);

    // Out-of-range reactionTimeMs (< 100 ms)
    await request(app)
      .post('/api/adaptive/submit')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ category: 'ATTENTION', isCorrect: true, reactionTimeMs: 5 })
      .expect(400);

    // Non-6-digit pairing claim code
    await request(app).post('/api/pairing/claim').send({ code: 'abc' }).expect(400);
  });

  it('blocks child device tokens from parent-only endpoints (RBAC enforcement)', async () => {
    const parent = await registerParentFixture(app);
    const child = await createAndPairChildFixture(app, parent.token);

    // Child device token must be rejected from /api/analytics/:childId, /api/pairing/generate, and /api/auth/me
    await request(app)
      .get(`/api/analytics/${child.childId}`)
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(401);

    await request(app)
      .post('/api/pairing/generate')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .send({ childId: child.childId })
      .expect(401);

    await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${child.deviceToken}`)
      .expect(401);
  });
});
