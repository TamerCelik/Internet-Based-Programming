import rateLimit, { RateLimitRequestHandler } from 'express-rate-limit';
import { env } from '../config/env';

export function createApiLimiter(): RateLimitRequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: () => Number(process.env.API_RATE_LIMIT_MAX ?? env.rateLimit.apiMax),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
  });
}

export function createSensitiveEndpointLimiter(): RateLimitRequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: () => Number(process.env.SENSITIVE_RATE_LIMIT_MAX ?? env.rateLimit.sensitiveMax),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many PIN or pairing attempts, please wait before retrying.' },
  });
}
