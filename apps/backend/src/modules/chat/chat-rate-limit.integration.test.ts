import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import { ChatSlidingWindowRateLimiter } from '../../middleware/chat-rate-limit.js';

describe('Redis Sliding-Window Chat Rate Limiter Integration Tests (Section 40)', () => {
  const redisUrl = process.env['REDIS_URL'];
  let redis: Redis | null = null;
  const testNamespace = `krikbuzz:test:rl:${randomUUID().slice(0, 8)}:`;

  beforeAll(async () => {
    if (!redisUrl) {
      return;
    }
    redis = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
    });
    await redis.connect();
  });

  afterAll(async () => {
    if (redis) {
      const keys = await redis.keys(`${testNamespace}*`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
      await redis.quit();
    }
  });

  it('allows 5 requests, rejects 6th without extending window, handles 20 concurrent requests safely, and resets after 10s', async () => {
    if (!redis) {
      throw new Error('REDIS_URL is not set. Redis rate-limit integration tests require Redis.');
    }

    let clockMs = 1_700_000_100_000;
    const limiter = new ChatSlidingWindowRateLimiter({
      redisClientProvider: () => redis,
      keyPrefix: testNamespace,
      limit: 5,
      windowMs: 10_000,
      nowMsProvider: () => clockMs,
    });

    const userId = `u-${randomUUID()}`;
    const otherUserId = `u-${randomUUID()}`;

    // 5 valid requests in window
    for (let i = 0; i < 5; i += 1) {
      const res = await limiter.consumeAttempt(userId);
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(4 - i);
    }

    // Advance 3s: 6th request rejected with Retry-After ~7s; rejected request must NOT extend window
    clockMs += 3000;
    const blocked = await limiter.consumeAttempt(userId);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(7);

    // Other user remains unaffected
    const otherRes = await limiter.consumeAttempt(otherUserId);
    expect(otherRes.allowed).toBe(true);

    // Advance past 10s from initial 5 requests (10,001ms total) -> slots reopen cleanly
    clockMs += 7001;
    const reopened = await limiter.consumeAttempt(userId);
    expect(reopened.allowed).toBe(true);

    // 20 simultaneous requests for a fresh user must allow strictly 5 and reject 15
    const concurrentUser = `u-${randomUUID()}`;
    const parallelLimiter = new ChatSlidingWindowRateLimiter({
      redisClientProvider: () => redis,
      keyPrefix: testNamespace,
      limit: 5,
      windowMs: 10_000,
    });
    const batch = await Promise.all(
      Array.from({ length: 20 }, () => parallelLimiter.consumeAttempt(concurrentUser)),
    );
    const allowedCount = batch.filter((r) => r.allowed).length;
    const rejectedCount = batch.filter((r) => !r.allowed).length;
    expect(allowedCount).toBe(5);
    expect(rejectedCount).toBe(15);
  });
});
