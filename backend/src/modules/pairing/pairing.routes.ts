import { Router } from 'express';
import { z } from 'zod';
import { ParentJwtPayload, requireParentAuth } from '../../middleware/auth.middleware';
import { createSensitiveEndpointLimiter } from '../../middleware/rateLimiter';
import { pairingService } from './pairing.service';

export const pairingRouter = Router();
const claimLimiter = createSensitiveEndpointLimiter();

const createChildSchema = z.object({
  nickname: z.string().min(2).max(40),
  ageGroup: z.enum(['3-5', '6-8', '9-11']),
  dailyLimitMinutes: z.number().int().min(10).max(240).optional(),
});

const generateCodeSchema = z.object({
  childId: z.string().uuid(),
});

const claimCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Pairing code must be 6 digits'),
});

pairingRouter.post('/children', requireParentAuth, async (req, res, next) => {
  try {
    const data = createChildSchema.parse(req.body);
    const user = req.user as ParentJwtPayload;
    const child = await pairingService.createChildProfile(user.parentId, data);
    res.status(201).json({ child });
  } catch (err) {
    next(err);
  }
});

pairingRouter.get('/children', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;
    const children = await pairingService.listChildren(user.parentId);
    res.json({ children });
  } catch (err) {
    next(err);
  }
});

pairingRouter.post('/generate', requireParentAuth, async (req, res, next) => {
  try {
    const { childId } = generateCodeSchema.parse(req.body);
    const user = req.user as ParentJwtPayload;
    const result = await pairingService.generatePairingCode(user.parentId, childId);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

pairingRouter.post('/claim', claimLimiter, async (req, res, next) => {
  try {
    const { code } = claimCodeSchema.parse(req.body);
    const result = await pairingService.claimPairingCode(code);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
