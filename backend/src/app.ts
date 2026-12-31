import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import { requireChildOrParentAuth } from './middleware/auth.middleware';
import { createApiLimiter } from './middleware/rateLimiter';
import { authRouter } from './modules/auth/auth.routes';
import { pairingRouter } from './modules/pairing/pairing.routes';
import { contactsRouter } from './modules/contacts/contacts.routes';
import { adaptiveRouter } from './modules/adaptive/adaptive.routes';
import { screenTimeRouter } from './modules/screentime/screentime.routes';
import { analyticsRouter } from './modules/analytics/analytics.routes';
import { callsRouter } from './modules/calls/calls.routes';
import { privacyRouter } from './modules/privacy/privacy.routes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', createApiLimiter());

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'parent-child-platform-backend',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/webrtc/ice-servers', requireChildOrParentAuth, (_req, res) => {
    const iceServers: Array<Record<string, unknown>> = [{ urls: env.webrtc.stunUrl }];
    if (env.webrtc.turnUrl) {
      iceServers.push({
        urls: env.webrtc.turnUrl,
        username: env.webrtc.turnUsername,
        credential: env.webrtc.turnCredential,
      });
    }
    res.json({ iceServers });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/pairing', pairingRouter);
  app.use('/api/contacts', contactsRouter);
  app.use('/api/adaptive', adaptiveRouter);
  app.use('/api/screentime', screenTimeRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/calls', callsRouter);
  app.use('/api/privacy', privacyRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  app.use(errorHandler);
  return app;
}
