import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Redis } from 'ioredis';
import { normalizeEmail } from '@krikbuzz/shared';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getRedisClient } from '../services/redis.js';
import { AppError } from '../utils/AppError.js';

// Atomic fixed-window counter: increments key and sets expiration only when first created.
const ATOMIC_INCR_WITH_TTL_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`;

export interface AuthRateLimitOptions {
  redisClientProvider?: () => Redis | null;
  keyPrefix?: string;
  loginLimit?: number;
  loginWindowSeconds?: number;
  signupLimit?: number;
  signupWindowSeconds?: number;
  refreshLimit?: number;
  refreshWindowSeconds?: number;
}

function hashAccountIdentifier(normalizedEmail: string): string {
  return crypto.createHash('sha256').update(normalizedEmail).digest('hex').slice(0, 32);
}

async function getConnectedRedis(provider: () => Redis | null): Promise<Redis> {
  const client = provider();
  if (!client) {
    throw new AppError(
      503,
      'AUTH_SERVICE_UNAVAILABLE',
      'Authentication rate-limit service is unavailable',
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
      'AUTH_SERVICE_UNAVAILABLE',
      'Authentication rate-limit service is unavailable',
    );
  }
}

async function consumeRateLimit(
  redis: Redis,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  try {
    const result = (await redis.eval(ATOMIC_INCR_WITH_TTL_LUA, 1, key, String(windowSeconds))) as [
      number | string,
      number | string,
    ];
    const count = Number(result[0]);
    const ttl = Math.max(1, Number(result[1]));
    return {
      allowed: count <= limit,
      retryAfterSeconds: ttl,
    };
  } catch {
    throw new AppError(
      503,
      'AUTH_SERVICE_UNAVAILABLE',
      'Authentication rate-limit service is unavailable',
    );
  }
}

export function createAuthRateLimiters(options: AuthRateLimitOptions = {}) {
  const redisProvider = options.redisClientProvider ?? getRedisClient;
  const keyPrefix = options.keyPrefix ?? '';

  const loginRateLimit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const env = getEnv();
      const limit = options.loginLimit ?? env.AUTH_LOGIN_RATE_LIMIT;
      const windowSeconds = options.loginWindowSeconds ?? env.AUTH_LOGIN_WINDOW_SECONDS;
      const redis = await getConnectedRedis(redisProvider);
      const clientIp = req.ip || 'unknown';

      const ipCheck = await consumeRateLimit(
        redis,
        `${keyPrefix}auth:rl:login:ip:${clientIp}`,
        limit,
        windowSeconds,
      );

      if (!ipCheck.allowed) {
        logger.warn({ requestId: req.requestId, scope: 'login_ip' }, 'Rate limit exceeded');
        res.setHeader('Retry-After', String(ipCheck.retryAfterSeconds));
        next(
          new AppError(429, 'RATE_LIMIT_EXCEEDED', 'Too many attempts. Please try again later.'),
        );
        return;
      }

      const rawEmail = (req.body as { email?: unknown } | undefined)?.email;
      if (typeof rawEmail === 'string' && rawEmail.trim().length > 0) {
        const accountHash = hashAccountIdentifier(normalizeEmail(rawEmail));
        const accountCheck = await consumeRateLimit(
          redis,
          `${keyPrefix}auth:rl:login:acct:${accountHash}`,
          limit,
          windowSeconds,
        );

        if (!accountCheck.allowed) {
          logger.warn({ requestId: req.requestId, scope: 'login_account' }, 'Rate limit exceeded');
          res.setHeader('Retry-After', String(accountCheck.retryAfterSeconds));
          next(
            new AppError(429, 'RATE_LIMIT_EXCEEDED', 'Too many attempts. Please try again later.'),
          );
          return;
        }
      }

      next();
    } catch (error) {
      next(error);
    }
  };

  const signupRateLimit = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const env = getEnv();
      const limit = options.signupLimit ?? env.AUTH_SIGNUP_RATE_LIMIT;
      const windowSeconds = options.signupWindowSeconds ?? env.AUTH_SIGNUP_WINDOW_SECONDS;
      const redis = await getConnectedRedis(redisProvider);
      const clientIp = req.ip || 'unknown';

      const ipCheck = await consumeRateLimit(
        redis,
        `${keyPrefix}auth:rl:signup:ip:${clientIp}`,
        limit,
        windowSeconds,
      );

      if (!ipCheck.allowed) {
        logger.warn({ requestId: req.requestId, scope: 'signup_ip' }, 'Rate limit exceeded');
        res.setHeader('Retry-After', String(ipCheck.retryAfterSeconds));
        next(
          new AppError(429, 'RATE_LIMIT_EXCEEDED', 'Too many attempts. Please try again later.'),
        );
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };

  const refreshRateLimit = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const env = getEnv();
      const limit = options.refreshLimit ?? env.AUTH_REFRESH_RATE_LIMIT;
      const windowSeconds = options.refreshWindowSeconds ?? env.AUTH_REFRESH_WINDOW_SECONDS;
      const redis = await getConnectedRedis(redisProvider);
      const clientIp = req.ip || 'unknown';

      const ipCheck = await consumeRateLimit(
        redis,
        `${keyPrefix}auth:rl:refresh:ip:${clientIp}`,
        limit,
        windowSeconds,
      );

      if (!ipCheck.allowed) {
        logger.warn({ requestId: req.requestId, scope: 'refresh_ip' }, 'Rate limit exceeded');
        res.setHeader('Retry-After', String(ipCheck.retryAfterSeconds));
        next(new AppError(429, 'RATE_LIMIT_EXCEEDED', 'Too many refresh attempts. Please wait.'));
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };

  return { loginRateLimit, signupRateLimit, refreshRateLimit };
}

export const { loginRateLimit, signupRateLimit, refreshRateLimit } = createAuthRateLimiters();
