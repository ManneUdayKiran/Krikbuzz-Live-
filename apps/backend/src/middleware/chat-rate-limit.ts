import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getRedisClient } from '../services/redis.js';
import { AppError } from '../utils/AppError.js';

/**
 * Atomic Redis sorted-set sliding-window rate limiter using Redis server TIME.
 * Window semantics: open-left (nowMs - windowMs, nowMs].
 * Rejected attempts never add entries or extend the window TTL.
 */
export const CHAT_SLIDING_WINDOW_TIME_LUA = `
local t = redis.call("TIME")
local nowMs = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local windowMs = tonumber(ARGV[1])
local maxCount = tonumber(ARGV[2])
local member = ARGV[3]
local cutoff = nowMs - windowMs

redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", cutoff)
local count = redis.call("ZCARD", KEYS[1])

if count >= maxCount then
  local oldest = redis.call("ZRANGE", KEYS[1], 0, 0, "WITHSCORES")
  local oldestScore = nowMs
  if oldest[2] ~= nil then
    oldestScore = tonumber(oldest[2])
  end
  local retryMs = math.max(1, windowMs - (nowMs - oldestScore))
  return { 0, 0, retryMs }
end

redis.call("ZADD", KEYS[1], nowMs, member)
redis.call("PEXPIRE", KEYS[1], windowMs)
return { 1, maxCount - (count + 1), 0 }
`;

/**
 * Variant accepting a deterministic clock timestamp (used only in isolated unit/boundary tests
 * where deterministic millisecond advancement is required without waiting 10 wall-clock seconds).
 */
export const CHAT_SLIDING_WINDOW_EXPLICIT_NOW_LUA = `
local nowMs = tonumber(ARGV[4])
local windowMs = tonumber(ARGV[1])
local maxCount = tonumber(ARGV[2])
local member = ARGV[3]
local cutoff = nowMs - windowMs

redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", cutoff)
local count = redis.call("ZCARD", KEYS[1])

if count >= maxCount then
  local oldest = redis.call("ZRANGE", KEYS[1], 0, 0, "WITHSCORES")
  local oldestScore = nowMs
  if oldest[2] ~= nil then
    oldestScore = tonumber(oldest[2])
  end
  local retryMs = math.max(1, windowMs - (nowMs - oldestScore))
  return { 0, 0, retryMs }
end

redis.call("ZADD", KEYS[1], nowMs, member)
redis.call("PEXPIRE", KEYS[1], windowMs)
return { 1, maxCount - (count + 1), 0 }
`;

export interface ChatRateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export interface ChatRateLimiterOptions {
  redisClientProvider?: () => Redis | null;
  keyPrefix?: string;
  limit?: number;
  windowMs?: number;
  nowMsProvider?: () => number;
}

export class ChatRateLimitError extends AppError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, limit: number, windowMs: number) {
    const windowSec = Math.max(1, Math.round(windowMs / 1000));
    super(
      429,
      'CHAT_RATE_LIMIT_EXCEEDED',
      `You can send up to ${limit} messages every ${windowSec} seconds.`,
      undefined,
      { retryAfterSeconds },
    );
    this.name = 'ChatRateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ChatSlidingWindowRateLimiter {
  private readonly redisProvider: () => Redis | null;
  private readonly explicitKeyPrefix: string | undefined;
  private readonly explicitLimit: number | undefined;
  private readonly explicitWindowMs: number | undefined;
  private readonly nowMsProvider: (() => number) | undefined;

  constructor(options: ChatRateLimiterOptions = {}) {
    this.redisProvider = options.redisClientProvider ?? getRedisClient;
    this.explicitKeyPrefix = options.keyPrefix;
    this.explicitLimit = options.limit;
    this.explicitWindowMs = options.windowMs;
    this.nowMsProvider = options.nowMsProvider;
  }

  private async getConnectedRedis(): Promise<Redis> {
    const client = this.redisProvider();
    if (!client) {
      throw new AppError(
        503,
        'CHAT_SERVICE_UNAVAILABLE',
        'Chat rate-limit service is temporarily unavailable',
      );
    }

    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      return client;
    } catch {
      throw new AppError(
        503,
        'CHAT_SERVICE_UNAVAILABLE',
        'Chat rate-limit service is temporarily unavailable',
      );
    }
  }

  public async consumeAttempt(userId: string): Promise<ChatRateLimitCheckResult> {
    const env = getEnv();
    const limit = this.explicitLimit ?? env.CHAT_RATE_LIMIT_MAX;
    const windowMs = this.explicitWindowMs ?? env.CHAT_RATE_LIMIT_WINDOW_MS;
    const prefix = this.explicitKeyPrefix ?? `${env.REDIS_CHANNEL_PREFIX}:`;
    const key = `${prefix}chat:rate:${userId}`;
    const member = randomUUID();

    const redis = await this.getConnectedRedis();

    try {
      const rawResult = this.nowMsProvider
        ? ((await redis.eval(
            CHAT_SLIDING_WINDOW_EXPLICIT_NOW_LUA,
            1,
            key,
            String(windowMs),
            String(limit),
            member,
            String(this.nowMsProvider()),
          )) as [number | string, number | string, number | string])
        : ((await redis.eval(
            CHAT_SLIDING_WINDOW_TIME_LUA,
            1,
            key,
            String(windowMs),
            String(limit),
            member,
          )) as [number | string, number | string, number | string]);

      const allowed = Number(rawResult[0]) === 1;
      const remaining = Math.max(0, Number(rawResult[1]));
      const retryMs = Number(rawResult[2]);
      const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil(retryMs / 1000));

      return {
        allowed,
        limit,
        remaining,
        retryAfterSeconds,
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.warn(
        { err: error instanceof Error ? error.message : String(error) },
        'Redis error executing chat rate-limit Lua script',
      );
      throw new AppError(
        503,
        'CHAT_SERVICE_UNAVAILABLE',
        'Chat rate-limit service is temporarily unavailable',
      );
    }
  }
}

export const defaultChatRateLimiter = new ChatSlidingWindowRateLimiter();
