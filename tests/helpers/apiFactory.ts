import http from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { Express } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from '../../backend/src/app';
import { attachSignalingServer } from '../../backend/src/signaling/socket';

export interface RegisteredParentFixture {
  token: string;
  parent: {
    id: string;
    email: string;
    displayName: string;
    kvkkConsentAt: string;
  };
}

export interface PairedChildFixture {
  childId: string;
  nickname: string;
  pairingCode: string;
  deviceToken: string;
}

export function buildTestApp(): Express {
  process.env.API_RATE_LIMIT_MAX = process.env.API_RATE_LIMIT_MAX ?? '1000';
  process.env.SENSITIVE_RATE_LIMIT_MAX = process.env.SENSITIVE_RATE_LIMIT_MAX ?? '200';
  return createApp();
}

export async function registerParentFixture(
  app: Express,
  overrides: Partial<{
    email: string;
    password: string;
    pin: string;
    displayName: string;
  }> = {}
): Promise<RegisteredParentFixture> {
  const email =
    overrides.email ?? `parent.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@example.com`;
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      email,
      password: overrides.password ?? 'SecurePass123!',
      pin: overrides.pin ?? '1234',
      displayName: overrides.displayName ?? 'Test Anne',
      kvkkConsent: true,
    })
    .expect(201);

  return {
    token: res.body.token,
    parent: res.body.parent,
  };
}

export async function createAndPairChildFixture(
  app: Express,
  parentToken: string,
  overrides: Partial<{
    nickname: string;
    ageGroup: '3-5' | '6-8' | '9-11';
    dailyLimitMinutes: number;
  }> = {}
): Promise<PairedChildFixture> {
  const createRes = await request(app)
    .post('/api/pairing/children')
    .set('Authorization', `Bearer ${parentToken}`)
    .send({
      nickname: overrides.nickname ?? 'Efe',
      ageGroup: overrides.ageGroup ?? '6-8',
      dailyLimitMinutes: overrides.dailyLimitMinutes ?? 45,
    })
    .expect(201);

  const childId: string = createRes.body.child.id;

  const genRes = await request(app)
    .post('/api/pairing/generate')
    .set('Authorization', `Bearer ${parentToken}`)
    .send({ childId })
    .expect(201);

  const pairingCode: string = genRes.body.code;

  const claimRes = await request(app)
    .post('/api/pairing/claim')
    .send({ code: pairingCode })
    .expect(200);

  return {
    childId,
    nickname: createRes.body.child.nickname,
    pairingCode,
    deviceToken: claimRes.body.deviceToken,
  };
}

export async function startTestHttpAndSignalingServer(): Promise<{
  app: Express;
  httpServer: http.Server;
  io: SocketIOServer;
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = buildTestApp();
  const httpServer = http.createServer(app);
  const io = attachSignalingServer(httpServer);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    app,
    httpServer,
    io,
    baseUrl,
    close: () =>
      new Promise<void>((resolve) => {
        io.close(() => {
          httpServer.close(() => resolve());
        });
      }),
  };
}
