import { Router } from 'express';
import { z } from 'zod';
import {
  ParentJwtPayload,
  requireChildOrParentAuth,
  requireParentAuth,
} from '../../middleware/auth.middleware';
import { listChildCallLogs, recordCallSetupMetric } from './calls.service';

export const callsRouter = Router();

const setupMetricSchema = z.object({
  setupDurationMs: z.number().int().min(1).max(60000),
});

callsRouter.get('/:childId', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;
    const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;
    const limit = Number.isFinite(rawLimit) ? rawLimit : 25;
    const result = await listChildCallLogs(req.params.childId, user.parentId, limit);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

callsRouter.patch('/:callId/setup-metrics', requireChildOrParentAuth, async (req, res, next) => {
  try {
    const { setupDurationMs } = setupMetricSchema.parse(req.body);
    const result = await recordCallSetupMetric(req.params.callId, setupDurationMs, req.user!);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
