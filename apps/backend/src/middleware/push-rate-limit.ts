import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Redis } from 'ioredis';
import { getEnv } from '../config/env.js';
import { getRedisClient } from '../services/redis.js';

const PUSH_SLIDING_WINDOW_LUA = `
local t = redis.call("TIME")
local nowMs = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local windowMs = tonumber(ARGV[1])
local maxCount = tonumber(ARGV[2])
local member = ARGV[3]
local cutoff = nowMs - windowMs

redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", cutoff)
local count = redis.call("ZCARD", KEYS[1])

if count >= maxCount then
  return { 0, 0, windowMs }
end

redis.call("ZADD", KEYS[1], nowMs, member)
redis.call("PEXPIRE", KEYS[1], windowMs)
return { 1, maxCount - (count + 1), 0 }
`;

const memoryBuckets = new Map<string, number[]>();

export function createPushTestRateLimitMiddleware(options?: {
  redisClientProvider?: () => Redis | null;
  maxRequests?: number;
  windowMs?: number;
}): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const env = getEnv();
    const maxCount = options?.maxRequests ?? env.PUSH_TEST_RATE_LIMIT_MAX;
    const windowMs = options?.windowMs ?? env.PUSH_TEST_RATE_LIMIT_WINDOW_MS;
    const userId = req.user?.id ?? req.ip ?? 'anon';
    const key = `krikbuzz:ratelimit:push-test:${userId}`;
    const redis = (options?.redisClientProvider ?? getRedisClient)();

    try {
      if (redis && redis.status === 'ready') {
        const resTuple = (await redis.eval(
          PUSH_SLIDING_WINDOW_LUA,
          1,
          key,
          String(windowMs),
          String(maxCount),
          randomUUID(),
        )) as [number, number, number];

        if (Number(resTuple[0]) === 0) {
          res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
          res.status(429).json({
            error: {
              code: 'PUSH_TEST_RATE_LIMIT_EXCEEDED',
              message: 'Too many test notifications sent. Please wait before trying again.',
            },
          });
          return;
        }
        next();
        return;
      }
    } catch {
      // Fallback safely to bounded in-memory window if Redis temporarily unavailable
    }

    const now = Date.now();
    const cutoff = now - windowMs;
    const list = (memoryBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
    if (list.length >= maxCount) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({
        error: {
          code: 'PUSH_TEST_RATE_LIMIT_EXCEEDED',
          message: 'Too many test notifications sent. Please wait before trying again.',
        },
      });
      return;
    }
    list.push(now);
    memoryBuckets.set(key, list);
    next();
  };
}
