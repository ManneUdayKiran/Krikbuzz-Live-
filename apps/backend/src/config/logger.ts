import pino from 'pino';
import { getEnv } from './env.js';

export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
  'req.body.password',
  'req.body.passwordHash',
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'token',
  '*.token',
  'jwt',
  '*.jwt',
  'secret',
  '*.secret',
  'apiKey',
  '*.apiKey',
  'groqApiKey',
  'databaseUrl',
  'DATABASE_URL',
  'JWT_SECRET',
  'ADMIN_PASSWORD',
  'GROQ_API_KEY',
  'VAPID_PRIVATE_KEY',
  'POSTGRES_PASSWORD',
  'p256dh',
  '*.p256dh',
  'auth',
  '*.auth',
  'subscription.keys',
];

export function createLogger(serviceName: string): pino.Logger {
  const env = getEnv();

  return pino({
    name: serviceName,
    level: env.NODE_ENV === 'test' && !process.env['LOG_LEVEL'] ? 'silent' : env.LOG_LEVEL,
    redact: {
      paths: REDACTED_PATHS,
      censor: '[REDACTED]',
    },
    base: {
      service: serviceName,
      instanceId: env.INSTANCE_ID,
      env: env.NODE_ENV,
    },
  });
}

export const logger = createLogger('backend');
