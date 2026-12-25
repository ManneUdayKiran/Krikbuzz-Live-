import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Redis } from 'ioredis';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AskRateLimitError } from '../modules/ask/ask.errors.js';
import { askMetrics } from '../modules/ask/ask.metrics.js';
import { authRepository, type AuthRepository } from '../modules/auth/auth.repository.js';
import { getRedisClient } from '../services/redis.js';
import {
  tokenRevocationService,
  type TokenRevocationService,
} from '../services/token-revocation.service.js';
import { tokenService, type TokenService } from '../services/token.service.js';

const ASK_SLIDING_WINDOW_LUA = `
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

export interface AskRateLimiterOptions {
  redisClientProvider?: () => Redis | null;
  authLimit?: number;
  guestLimit?: number;
  windowMs?: number;
  keyPrefix?: string;
}

export class AskSlidingWindowRateLimiter {
  private readonly redisProvider: () => Redis | null;
  private readonly explicitAuthLimit: number | undefined;
  private readonly explicitGuestLimit: number | undefined;
  private readonly explicitWindowMs: number | undefined;
  private readonly keyPrefix: string | undefined;
  private readonly memoryBuckets = new Map<string, number[]>();

  constructor(options: AskRateLimiterOptions = {}) {
    this.redisProvider = options.redisClientProvider ?? getRedisClient;
    this.explicitAuthLimit = options.authLimit;
    this.explicitGuestLimit = options.guestLimit;
    this.explicitWindowMs = options.windowMs;
    this.keyPrefix = options.keyPrefix;
  }

  public async checkLimit(params: {
    subjectKey: string;
    isAuthenticated: boolean;
  }): Promise<{ limit: number; remaining: number; resetMs: number }> {
    const env = getEnv();
    const limit = params.isAuthenticated
      ? (this.explicitAuthLimit ?? env.ASK_AUTH_RATE_LIMIT)
      : (this.explicitGuestLimit ?? env.ASK_GUEST_RATE_LIMIT);
    const windowMs = this.explicitWindowMs ?? env.ASK_RATE_WINDOW_MS;
    const prefix = this.keyPrefix ?? env.REDIS_CHANNEL_PREFIX;
    const redisKey = `${prefix}:ask:ratelimit:${params.subjectKey}`;

    const redis = this.redisProvider();
    if (redis && redis.status === 'ready') {
      try {
        const res = (await redis.eval(
          ASK_SLIDING_WINDOW_LUA,
          1,
          redisKey,
          String(windowMs),
          String(limit),
          randomUUID(),
        )) as [number, number, number];
        const allowed = Number(res[0]) === 1;
        const remaining = Number(res[1]);
        const retryMs = Number(res[2]);
        if (!allowed) {
          throw new AskRateLimitError(Math.max(1, Math.ceil(retryMs / 1000)), limit, windowMs);
        }
        return { limit, remaining, resetMs: windowMs };
      } catch (err) {
        if (err instanceof AskRateLimitError) {
          throw err;
        }
        logger.debug({ err }, 'Ask Redis rate-limit check failed; falling back to local window');
      }
    }

    // Bounded in-memory fallback sliding window when Redis is unavailable locally
    const now = Date.now();
    const cutoff = now - windowMs;
    const existing = (this.memoryBuckets.get(redisKey) ?? []).filter((ts) => ts > cutoff);
    if (existing.length >= limit) {
      const oldest = existing[0] ?? now;
      const retryMs = Math.max(1, windowMs - (now - oldest));
      throw new AskRateLimitError(Math.max(1, Math.ceil(retryMs / 1000)), limit, windowMs);
    }
    existing.push(now);
    if (this.memoryBuckets.size > 2000) {
      const oldestKey = this.memoryBuckets.keys().next().value;
      if (oldestKey) this.memoryBuckets.delete(oldestKey);
    }
    this.memoryBuckets.set(redisKey, existing);
    return { limit, remaining: Math.max(0, limit - existing.length), resetMs: windowMs };
  }
}

export function createOptionalAuthenticateMiddleware(deps?: {
  tokens?: TokenService;
  revocation?: TokenRevocationService;
  repository?: AuthRepository;
}): RequestHandler {
  const tokens = deps?.tokens ?? tokenService;
  const revocation = deps?.revocation ?? tokenRevocationService;
  const repository = deps?.repository ?? authRepository;

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.header('authorization');
    if (!authHeader || authHeader.trim().length === 0) {
      next();
      return;
    }

    try {
      const token = tokens.extractBearerToken(authHeader);
      const claims = tokens.verifyAccessToken(token);
      const revoked = await revocation.isTokenRevoked(claims.jti);
      if (!revoked) {
        const dbUser = await repository.findUserById(claims.sub);
        if (dbUser && dbUser.isActive) {
          req.user = {
            id: dbUser.id,
            name: dbUser.name,
            email: dbUser.email,
            role: dbUser.role,
            createdAt: dbUser.createdAt,
          };
          req.auth = { jti: claims.jti, exp: claims.exp };
        }
      }
      next();
    } catch {
      // Allow public match Q&A to continue as guest if an optional stale client token fails
      next();
    }
  };
}

export function createAskRateLimitMiddleware(
  limiter: AskSlidingWindowRateLimiter = new AskSlidingWindowRateLimiter(),
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const isAuthenticated = Boolean(req.user?.id);
      const subjectKey = isAuthenticated
        ? `user:${req.user!.id}`
        : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
      const status = await limiter.checkLimit({ subjectKey, isAuthenticated });
      res.setHeader('X-RateLimit-Limit', String(status.limit));
      res.setHeader('X-RateLimit-Remaining', String(status.remaining));
      next();
    } catch (err) {
      if (err instanceof AskRateLimitError) {
        askMetrics.recordRateLimited();
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      next(err);
    }
  };
}
