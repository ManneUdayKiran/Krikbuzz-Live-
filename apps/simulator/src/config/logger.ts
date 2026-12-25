import pino from 'pino';
import { getSimulatorEnv } from './env.js';

export function createSimulatorLogger() {
  const env = getSimulatorEnv();
  return pino({
    name: 'simulator',
    level: env.SIMULATION_LOG_LEVEL ?? env.LOG_LEVEL,
    redact: {
      paths: ['DATABASE_URL', 'REDIS_URL', 'GROQ_API_KEY', 'JWT_SECRET', 'ADMIN_PASSWORD'],
      censor: '[REDACTED]',
    },
    base: {
      service: 'simulator',
      env: env.NODE_ENV,
    },
  });
}

export const logger = createSimulatorLogger();
