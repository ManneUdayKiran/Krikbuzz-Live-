import { Redis } from 'ioredis';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';

let redisClient: Redis | null = null;

function createRedisClient(url: string, forHealthCheck = false): Redis {
  const client = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 2000,
    commandTimeout: 2000,
    maxRetriesPerRequest: forHealthCheck ? 0 : 3,
    enableOfflineQueue: !forHealthCheck,
    retryStrategy: forHealthCheck
      ? () => null
      : (times: number) => {
          if (times > 5) {
            return null;
          }
          return Math.min(times * 250, 2000);
        },
  });

  client.on('error', (err: Error) => {
    logger.warn({ err: err.message || err.name || String(err) }, 'Redis client error');
  });

  return client;
}

export function getRedisClient(): Redis | null {
  const env = getEnv();
  if (!env.REDIS_URL) {
    return null;
  }

  if (!redisClient) {
    redisClient = createRedisClient(env.REDIS_URL);
  }
  return redisClient;
}

export async function checkRedisHealth(): Promise<boolean> {
  const env = getEnv();
  if (!env.REDIS_URL) {
    return false;
  }

  // If primary client is already ready, ping it directly without opening extra connections.
  if (redisClient && redisClient.status === 'ready') {
    try {
      const pong = await redisClient.ping();
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  // Otherwise use a bounded short-lived probe so readiness checks do not hang or leak retries.
  const probe = createRedisClient(env.REDIS_URL, true);
  try {
    await probe.connect();
    const pong = await probe.ping();
    return pong === 'PONG';
  } catch {
    return false;
  } finally {
    try {
      probe.disconnect();
    } catch {
      // Ignore disconnect errors on failed probe
    }
  }
}

export async function disconnectRedis(): Promise<void> {
  if (!redisClient) {
    return;
  }

  const client = redisClient;
  redisClient = null;

  try {
    if (client.status === 'ready' || client.status === 'connecting') {
      await client.quit();
    } else {
      client.disconnect();
    }
  } catch {
    client.disconnect();
  }
}
