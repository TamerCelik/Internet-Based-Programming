import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildTestApp,
  createAndPairChildFixture,
  registerParentFixture,
} from '../helpers/apiFactory';
import { clearTestDatabase, disconnectTestDatabase } from '../helpers/testDb';

describe('Auth, KVKK Consent & Child Device Pairing REST API', () => {
  const app = buildTestApp();

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('returns 200 OK from /api/health and requires auth for /api/webrtc/ice-servers', async () => {
    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.status).toBe('ok');

    await request(app).get('/api/webrtc/ice-servers').expect(401);

    const { token } = await registerParentFixture(app);
    const ice = await request(app)
      .get('/api/webrtc/ice-servers')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(Array.isArray(ice.body.iceServers)).toBe(true);
    expect(ice.body.iceServers[0].urls).toContain('stun:');
  });

  it('rejects parent registration when KVKK explicit consent is false or missing', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'nokvkk@example.com',
        password: 'Password123!',
        pin: '1234',
        displayName: 'Reddedilen Hesap',
        kvkkConsent: false,
      })
      .expect(400);

    expect(res.body.error).toBe('Validation error');
  });

  it('registers parent, prevents duplicate email, logs in, verifies PIN, and returns /me', async () => {
    const { token, parent } = await registerParentFixture(app, {
      email: 'Anne@Example.com',
      password: 'Password123!',
      pin: '4321',
      displayName: 'Ayşe Anne',
    });

    expect(parent.email).toBe('anne@example.com');
    expect(parent.kvkkConsentAt).toBeTruthy();

    // Duplicate registration -> 409
    await request(app)
      .post('/api/auth/register')
      .send({
        email: 'anne@example.com',
        password: 'Password123!',
        pin: '4321',
        displayName: 'Tekrar',
        kvkkConsent: true,
      })
      .expect(409);

    // Login -> 200
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ANNE@example.com', password: 'Password123!' })
      .expect(200);
    expect(loginRes.body.token).toBeTruthy();

    // Wrong password -> 401
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'anne@example.com', password: 'WrongPassword' })
      .expect(401);

    // PIN verification -> 200 valid, 403 invalid
    await request(app)
      .post('/api/auth/verify-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ pin: '4321' })
      .expect(200, { verified: true });

    await request(app)
      .post('/api/auth/verify-pin')
      .set('Authorization', `Bearer ${token}`)
      .send({ pin: '0000' })
      .expect(403);

    // Profile /me
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(meRes.body.parent.displayName).toBe('Ayşe Anne');
  });

  it('creates child profile, invalidates superseded pairing codes, and pairs child device', async () => {
    const { token } = await registerParentFixture(app, { displayName: 'Baba' });

    const createChildRes = await request(app)
      .post('/api/pairing/children')
      .set('Authorization', `Bearer ${token}`)
      .send({ nickname: 'Zeynep', ageGroup: '3-5', dailyLimitMinutes: 30 })
      .expect(201);

    const childId = createChildRes.body.child.id;
    expect(createChildRes.body.child.screenTimeRule.dailyLimitMinutes).toBe(30);
    expect(createChildRes.body.child.approvedContacts).toHaveLength(1);

    // First pairing code
    const firstCodeRes = await request(app)
      .post('/api/pairing/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ childId })
      .expect(201);

    // Second pairing code invalidates the first unused code (BUG-04 fix)
    const secondCodeRes = await request(app)
      .post('/api/pairing/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ childId })
      .expect(201);

    await request(app)
      .post('/api/pairing/claim')
      .send({ code: firstCodeRes.body.code })
      .expect(400);

    const claimRes = await request(app)
      .post('/api/pairing/claim')
      .send({ code: secondCodeRes.body.code })
      .expect(200);

    expect(claimRes.body.deviceToken).toBeTruthy();
    expect(claimRes.body.child.nickname).toBe('Zeynep');

    // Paired child token can fetch WebRTC ICE servers
    const paired = await createAndPairChildFixture(app, token, { nickname: 'Mert' });
    await request(app)
      .get('/api/webrtc/ice-servers')
      .set('Authorization', `Bearer ${paired.deviceToken}`)
      .expect(200);
  });
});
