import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import pino from 'pino';
import { z } from 'zod';
import {
  DEFAULT_GROQ_COMMENTARY_MODEL,
  DEFAULT_GROQ_SUMMARY_MODEL,
  DEFAULT_REDIS_CHANNEL_PREFIX,
} from '@krikbuzz/shared';

function loadRootEnv(startDir: string = process.cwd()): void {
  let current = path.resolve(startDir);
  while (true) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { workspaces?: unknown };
        if (Array.isArray(parsed.workspaces)) {
          const envPath = path.join(current, '.env');
          if (fs.existsSync(envPath)) {
            dotenv.config({ path: envPath, override: false });
          }
          return;
        }
      } catch {
        // Continue walking up
      }
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return;
    }
    current = parent;
  }
}

loadRootEnv();

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const workerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: optionalNonEmptyString,
  REDIS_URL: optionalNonEmptyString,
  REDIS_CHANNEL_PREFIX: z.string().trim().min(1).default(DEFAULT_REDIS_CHANNEL_PREFIX),
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(10).max(5000).default(50),
  OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(50),
  OUTBOX_LEASE_MS: z.coerce.number().int().min(1000).max(120_000).default(10_000),
  OUTBOX_MAX_RETRY_DELAY_MS: z.coerce.number().int().min(100).max(300_000).default(30_000),

  GROQ_API_KEY: optionalNonEmptyString,
  GROQ_COMMENTARY_MODEL: z.string().trim().min(1).default(DEFAULT_GROQ_COMMENTARY_MODEL),
  COMMENTARY_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v.toLowerCase() !== 'false')),
  COMMENTARY_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
  COMMENTARY_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  COMMENTARY_BACKOFF_MS: z.coerce.number().int().min(100).max(60_000).default(1000),
  COMMENTARY_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5000),
  COMMENTARY_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(20).max(500).default(80),
  COMMENTARY_MAX_CHARACTERS: z.coerce.number().int().min(80).max(300).default(200),
  COMMENTARY_BATCH_SIZE: z.coerce.number().int().min(1).max(10).default(1),
  COMMENTARY_BATCH_MAX_WAIT_MS: z.coerce.number().int().min(100).max(30_000).default(4000),
  COMMENTARY_CIRCUIT_FAILURE_THRESHOLD: z.coerce.number().int().min(1).max(50).default(5),
  COMMENTARY_CIRCUIT_COOLDOWN_MS: z.coerce.number().int().min(1000).max(300_000).default(30_000),
  COMMENTARY_RECOVERY_INTERVAL_MS: z.coerce.number().int().min(1000).max(300_000).default(30_000),
  COMMENTARY_RECOVERY_BATCH_SIZE: z.coerce.number().int().min(1).max(200).default(20),
  COMMENTARY_REQUESTS_PER_MINUTE: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(1).max(10_000).optional(),
  ),
  COMMENTARY_DAILY_REQUEST_BUDGET: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().int().min(1).max(10_000_000).optional(),
  ),

  GROQ_SUMMARY_MODEL: z.string().trim().min(1).default(DEFAULT_GROQ_SUMMARY_MODEL),
  SUMMARY_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v.toLowerCase() !== 'false')),
  SUMMARY_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  SUMMARY_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  SUMMARY_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(8000),
  SUMMARY_BACKOFF_MS: z.coerce.number().int().min(200).max(60_000).default(2000),
  SUMMARY_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(60).max(600).default(300),
  SUMMARY_RECOVERY_INTERVAL_MS: z.coerce.number().int().min(5000).max(300_000).default(60_000),
  SUMMARY_RECOVERY_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(5),

  VAPID_PUBLIC_KEY: optionalNonEmptyString,
  VAPID_PRIVATE_KEY: optionalNonEmptyString,
  VAPID_SUBJECT: optionalNonEmptyString,
  PUSH_NOTIFICATIONS_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v.toLowerCase() !== 'false')),
  PUSH_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(5),
  PUSH_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  PUSH_NOTIFICATION_TTL_SECONDS: z.coerce.number().int().min(10).max(86_400).default(120),
  PUSH_BACKOFF_MS: z.coerce.number().int().min(200).max(60_000).default(2000),
  PUSH_TRUSTED_ENDPOINT_HOSTS: optionalNonEmptyString,
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export const workerEnv: WorkerEnv = workerEnvSchema.parse(process.env);

export const workerLogger = pino({
  name: 'worker',
  level:
    workerEnv.NODE_ENV === 'test' && !process.env['LOG_LEVEL'] ? 'silent' : workerEnv.LOG_LEVEL,
  redact: {
    paths: [
      'DATABASE_URL',
      'REDIS_URL',
      'GROQ_API_KEY',
      'VAPID_PRIVATE_KEY',
      'JWT_SECRET',
      'p256dh',
      '*.p256dh',
      'auth',
      '*.auth',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'worker',
    env: workerEnv.NODE_ENV,
  },
});
