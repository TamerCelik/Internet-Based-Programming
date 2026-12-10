import { Router } from 'express';
import { z } from 'zod';
import { ParentJwtPayload, requireParentAuth } from '../../middleware/auth.middleware';
import { createSensitiveEndpointLimiter } from '../../middleware/rateLimiter';
import { authService } from './auth.service';

export const authRouter = Router();
const pinLimiter = createSensitiveEndpointLimiter();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  pin: z.string().regex(/^\d{4}$/, 'PIN must be exactly 4 digits'),
  displayName: z.string().min(2).max(60),
  kvkkConsent: z.literal(true, {
    errorMap: () => ({ message: 'KVKK explicit consent is required' }),
  }),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const verifyPinSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, 'PIN must be exactly 4 digits'),
});

authRouter.post('/register', async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const result = await authService.register(data);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const result = await authService.login(data);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/verify-pin', pinLimiter, requireParentAuth, async (req, res, next) => {
  try {
    const { pin } = verifyPinSchema.parse(req.body);
    const user = req.user as ParentJwtPayload;
    const result = await authService.verifyPin(user.parentId, pin);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;
    const parent = await authService.getProfile(user.parentId);
    res.json({ parent });
  } catch (err) {
    next(err);
  }
});
