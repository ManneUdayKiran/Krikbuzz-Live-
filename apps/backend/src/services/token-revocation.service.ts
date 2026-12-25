import type { Redis } from 'ioredis';
import { AppError } from '../utils/AppError.js';
import { getRedisClient } from './redis.js';

export interface TokenRevocationOptions {
  redisClientProvider?: () => Redis | null;
  keyPrefix?: string;
}

export class TokenRevocationService {
  private readonly redisClientProvider: () => Redis | null;
  private readonly keyPrefix: string;

  constructor(options: TokenRevocationOptions = {}) {
    this.redisClientProvider = options.redisClientProvider ?? getRedisClient;
    this.keyPrefix = options.keyPrefix ?? '';
  }

  private buildKey(jti: string): string {
    return `${this.keyPrefix}auth:revoked:${jti}`;
  }

  private async getConnectedRedis(): Promise<Redis> {
    const client = this.redisClientProvider();
    if (!client) {
      throw new AppError(
        503,
        'AUTH_SERVICE_UNAVAILABLE',
        'Authentication revocation service is unavailable',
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
        'Authentication revocation service is unavailable',
      );
    }
  }

  public async revokeToken(jti: string, expUnixSeconds: number): Promise<void> {
    const client = await this.getConnectedRedis();
    const nowUnixSeconds = Math.floor(Date.now() / 1000);
    const remainingSeconds = Math.max(1, expUnixSeconds - nowUnixSeconds);

    try {
      await client.set(this.buildKey(jti), '1', 'EX', remainingSeconds);
    } catch {
      throw new AppError(
        503,
        'AUTH_SERVICE_UNAVAILABLE',
        'Could not complete server-side token revocation',
      );
    }
  }

  public async isTokenRevoked(jti: string): Promise<boolean> {
    const client = await this.getConnectedRedis();

    try {
      const exists = await client.exists(this.buildKey(jti));
      return exists === 1;
    } catch {
      throw new AppError(503, 'AUTH_SERVICE_UNAVAILABLE', 'Authentication revocation check failed');
    }
  }
}

export const tokenRevocationService = new TokenRevocationService();
