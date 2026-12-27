import { z } from 'zod';
import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH_DEMO,
  AUTH_PASSWORD_MIN_LENGTH_PROD,
  CHAT_HISTORY_DEFAULT_LIMIT,
  CHAT_HISTORY_MAX_LIMIT,
  CHAT_MAX_MESSAGE_LENGTH,
  CHAT_RATE_LIMIT_MAX,
  CHAT_RATE_LIMIT_WINDOW_MS,
  DEFAULT_GROQ_COMMENTARY_MODEL,
  DEFAULT_GROQ_MODERATION_MODEL,
  DEFAULT_GROQ_QA_MODEL,
  DEFAULT_GROQ_SUMMARY_MODEL,
  DEFAULT_REDIS_CHANNEL_PREFIX,
  DEFAULT_SIMULATION_INTERVAL_MS,
  DEFAULT_WS_HEARTBEAT_INTERVAL_MS,
  DEFAULT_WS_MAX_BUFFERED_BYTES,
  DEFAULT_WS_MAX_PENDING_EVENTS,
  DEFAULT_WS_PATH,
  DEFAULT_WS_RECONCILIATION_INTERVAL_MS,
  DEFAULT_WS_REPLAY_BATCH_SIZE,
  DEMO_MATCH_ID,
} from '@krikbuzz/shared';
import { loadRootEnv } from './loadEnv.js';

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const jwtExpiresInSchema = z
  .string()
  .trim()
  .regex(
    /^(\d+)(s|m|h|d)?$/i,
    'JWT_EXPIRES_IN must be a positive duration like 3600, 15m, 1h, or 7d',
  )
  .default('15m');

const optionalBooleanString = z.preprocess((value) => {
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    if (trimmed === '') return undefined;
    if (trimmed === 'true' || trimmed === '1') return true;
    if (trimmed === 'false' || trimmed === '0') return false;
  }
  return value;
}, z.boolean().optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    INSTANCE_ID: z.string().trim().min(1).default('backend-a'),
    SCALED_HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(8080),
    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),

    DATABASE_URL: optionalNonEmptyString,
    DATABASE_POOL_LIMIT: z.coerce.number().int().min(1).max(100).optional(),
    POSTGRES_USER: optionalNonEmptyString,
    POSTGRES_PASSWORD: optionalNonEmptyString,
    POSTGRES_DB: optionalNonEmptyString,

    REDIS_URL: optionalNonEmptyString,
    REDIS_CHANNEL_PREFIX: z.string().trim().min(1).default(DEFAULT_REDIS_CHANNEL_PREFIX),

    WS_PATH: z.string().trim().startsWith('/').default(DEFAULT_WS_PATH),
    WS_HEARTBEAT_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(120_000)
      .default(DEFAULT_WS_HEARTBEAT_INTERVAL_MS),
    WS_MAX_BUFFERED_BYTES: z.coerce
      .number()
      .int()
      .min(16_384)
      .max(67_108_864)
      .default(DEFAULT_WS_MAX_BUFFERED_BYTES),
    WS_REPLAY_BATCH_SIZE: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .default(DEFAULT_WS_REPLAY_BATCH_SIZE),
    WS_MAX_PENDING_EVENTS: z.coerce
      .number()
      .int()
      .min(10)
      .max(10_000)
      .default(DEFAULT_WS_MAX_PENDING_EVENTS),
    WS_RECONCILIATION_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(50)
      .max(10_000)
      .default(DEFAULT_WS_RECONCILIATION_INTERVAL_MS),
    WS_MAX_PAYLOAD_BYTES: z.coerce.number().int().min(1024).max(1_048_576).default(16_384),

    JWT_SECRET: optionalNonEmptyString,
    JWT_EXPIRES_IN: jwtExpiresInSchema,
    JWT_ISSUER: z.string().min(1).default('krikbuzz-live'),
    JWT_AUDIENCE: z.string().min(1).default('krikbuzz-web'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    COOKIE_SECURE: optionalBooleanString,
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    TRUSTED_ORIGINS: optionalNonEmptyString,

    AUTH_LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).default(10),
    AUTH_LOGIN_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
    AUTH_SIGNUP_RATE_LIMIT: z.coerce.number().int().min(1).default(10),
    AUTH_SIGNUP_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
    AUTH_REFRESH_RATE_LIMIT: z.coerce.number().int().min(1).default(60),
    AUTH_REFRESH_WINDOW_SECONDS: z.coerce.number().int().min(1).default(60),
    AUTH_PASSWORD_MIN_LENGTH: z.coerce
      .number()
      .int()
      .min(AUTH_PASSWORD_MIN_LENGTH_DEMO)
      .max(AUTH_PASSWORD_MAX_LENGTH)
      .default(AUTH_PASSWORD_MIN_LENGTH_PROD),

    ADMIN_NAME: optionalNonEmptyString,
    ADMIN_EMAIL: optionalNonEmptyString,
    ADMIN_PASSWORD: optionalNonEmptyString,

    GROQ_API_KEY: optionalNonEmptyString,
    GROQ_COMMENTARY_MODEL: z.string().trim().min(1).default(DEFAULT_GROQ_COMMENTARY_MODEL),
    GROQ_MODERATION_MODEL: z.string().trim().min(1).default(DEFAULT_GROQ_MODERATION_MODEL),
    GROQ_QA_MODEL: z.string().trim().min(1).default(DEFAULT_GROQ_QA_MODEL),
    GROQ_SUMMARY_MODEL: z.string().trim().min(1).default(DEFAULT_GROQ_SUMMARY_MODEL),

    ASK_ENABLED: z
      .string()
      .optional()
      .transform((v) => (v === undefined ? true : v.toLowerCase() !== 'false')),
    ASK_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(6000),
    ASK_MAX_QUESTION_LENGTH: z.coerce.number().int().min(50).max(500).default(500),
    ASK_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(1),
    ASK_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(8),
    ASK_GUEST_RATE_LIMIT: z.coerce.number().int().min(1).max(500).default(15),
    ASK_AUTH_RATE_LIMIT: z.coerce.number().int().min(1).max(1000).default(30),
    ASK_RATE_WINDOW_MS: z.coerce.number().int().min(1000).max(600_000).default(60_000),
    ASK_INTENT_CACHE_TTL_SECONDS: z.coerce.number().int().min(5).max(86_400).default(3600),
    ASK_ANSWER_CACHE_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(30),
    ASK_CONTEXT_TTL_SECONDS: z.coerce.number().int().min(30).max(86_400).default(900),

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
    COMMENTARY_INPUT_COST_PER_MILLION: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.coerce.number().min(0).optional(),
    ),
    COMMENTARY_OUTPUT_COST_PER_MILLION: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.coerce.number().min(0).optional(),
    ),

    CHAT_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(CHAT_RATE_LIMIT_MAX),
    CHAT_RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(600_000)
      .default(CHAT_RATE_LIMIT_WINDOW_MS),
    CHAT_MAX_MESSAGE_LENGTH: z.coerce
      .number()
      .int()
      .min(50)
      .max(CHAT_MAX_MESSAGE_LENGTH)
      .default(CHAT_MAX_MESSAGE_LENGTH),
    CHAT_HISTORY_DEFAULT_LIMIT: z.coerce
      .number()
      .int()
      .min(1)
      .max(CHAT_HISTORY_MAX_LIMIT)
      .default(CHAT_HISTORY_DEFAULT_LIMIT),
    CHAT_HISTORY_MAX_LIMIT: z.coerce.number().int().min(1).max(200).default(CHAT_HISTORY_MAX_LIMIT),
    MODERATION_TIMEOUT_MS: z.coerce.number().int().min(200).max(30_000).default(4000),
    MODERATION_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(1),
    MODERATION_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(10),
    PRESENCE_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).max(120_000).default(15_000),
    PRESENCE_TTL_SECONDS: z.coerce.number().int().min(5).max(600).default(45),

    DEMO_MATCH_ID: z.string().min(1).default(DEMO_MATCH_ID),
    SIMULATION_ENABLED: z
      .string()
      .optional()
      .transform((v) => (v === undefined ? true : v.toLowerCase() !== 'false')),
    SIMULATION_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(3000, 'SIMULATION_INTERVAL_MS must not exceed 3000ms for demo cadence')
      .default(DEFAULT_SIMULATION_INTERVAL_MS),
    SIMULATION_RETRY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    SIMULATION_LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .optional(),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    VAPID_PUBLIC_KEY: optionalNonEmptyString,
    VAPID_PRIVATE_KEY: optionalNonEmptyString,
    VAPID_SUBJECT: optionalNonEmptyString,
    PUSH_NOTIFICATIONS_ENABLED: z
      .string()
      .optional()
      .transform((v) => (v === undefined ? true : v.toLowerCase() !== 'false')),
    PUSH_TRUSTED_ENDPOINT_HOSTS: optionalNonEmptyString,
    PUSH_NOTIFICATION_TTL_SECONDS: z.coerce.number().int().min(10).max(86_400).default(120),
    PUSH_TEST_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(5),
    PUSH_TEST_RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .max(3_600_000)
      .default(60_000),
  })
  .superRefine((data, ctx) => {
    if (data.DATABASE_URL !== undefined) {
      const lower = data.DATABASE_URL.toLowerCase();
      if (!lower.startsWith('postgresql://') && !lower.startsWith('postgres://')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL must start with postgresql:// or postgres://',
        });
      }
    }

    if (data.REDIS_URL !== undefined) {
      const lower = data.REDIS_URL.toLowerCase();
      if (!lower.startsWith('redis://') && !lower.startsWith('rediss://')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['REDIS_URL'],
          message: 'REDIS_URL must start with redis:// or rediss://',
        });
      }
    }

    if (data.JWT_SECRET !== undefined && Buffer.byteLength(data.JWT_SECRET, 'utf8') < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be at least 32 bytes',
      });
    }

    if (data.COOKIE_SAME_SITE === 'none') {
      const effectiveSecure = data.COOKIE_SECURE ?? data.NODE_ENV === 'production';
      if (!effectiveSecure) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['COOKIE_SAME_SITE'],
          message: 'COOKIE_SAME_SITE=none requires COOKIE_SECURE=true',
        });
      }
    }

    if (data.NODE_ENV === 'production') {
      if (!data.DATABASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL is required in production',
        });
      }
      if (!data.REDIS_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['REDIS_URL'],
          message: 'REDIS_URL is required in production',
        });
      }
      if (!data.JWT_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET is required in production',
        });
      }
    }
  });

export type BackendEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): BackendEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}

let cachedEnv: BackendEnv | null = null;

export function getEnv(): BackendEnv {
  if (!cachedEnv) {
    loadRootEnv();
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
