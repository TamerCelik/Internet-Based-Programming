import dotenv from 'dotenv';

dotenv.config();

function getEnv(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: getEnv(
    'DATABASE_URL',
    'postgresql://postgres:postgres_dev_password@localhost:5432/parent_child_platform?schema=public'
  ),
  jwtSecret: getEnv('JWT_SECRET', 'dev-only-jwt-secret-change-in-production'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  deviceJwtSecret: getEnv('DEVICE_JWT_SECRET', 'dev-only-device-secret-change-in-production'),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  rateLimit: {
    apiMax: Number(process.env.API_RATE_LIMIT_MAX ?? 300),
    sensitiveMax: Number(process.env.SENSITIVE_RATE_LIMIT_MAX ?? 10),
  },
  webrtc: {
    stunUrl: process.env.STUN_URL ?? 'stun:stun.l.google.com:19302',
    turnUrl: process.env.TURN_URL ?? '',
    turnUsername: process.env.TURN_USERNAME ?? '',
    turnCredential: process.env.TURN_CREDENTIAL ?? '',
  },
};
