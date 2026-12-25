import { createHash } from 'node:crypto';
import type { AskQuestionResponse, AskStructuredIntent } from '@krikbuzz/shared';
import type { Redis } from 'ioredis';
import { getEnv } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { getRedisClient } from '../../../services/redis.js';

export interface AskCacheServiceOptions {
  redisClientProvider?: () => Redis | null;
  intentTtlSeconds?: number;
  answerTtlSeconds?: number;
  keyPrefix?: string;
}

export class AskCacheService {
  private readonly redisProvider: () => Redis | null;
  private readonly intentTtlSeconds: number;
  private readonly answerTtlSeconds: number;
  private readonly keyPrefix: string;

  constructor(options: AskCacheServiceOptions = {}) {
    const env = getEnv();
    this.redisProvider = options.redisClientProvider ?? getRedisClient;
    this.intentTtlSeconds = options.intentTtlSeconds ?? env.ASK_INTENT_CACHE_TTL_SECONDS;
    this.answerTtlSeconds = options.answerTtlSeconds ?? env.ASK_ANSWER_CACHE_TTL_SECONDS;
    this.keyPrefix = options.keyPrefix ?? env.REDIS_CHANNEL_PREFIX;
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex').slice(0, 24);
  }

  public buildIntentCacheKey(params: {
    promptVersion: string;
    model: string;
    contextSignature: string;
    questionKey: string;
  }): string {
    const digest = this.hash(
      `${params.promptVersion}|${params.model}|${params.contextSignature}|${params.questionKey}`,
    );
    return `${this.keyPrefix}:ask:intent:${digest}`;
  }

  public buildAnswerCacheKey(params: {
    matchId: string;
    cycle: number;
    snapshotSeq: number;
    intent: string;
    entityKey: string;
    scope: string;
    language: string;
  }): string {
    const digest = this.hash(
      `${params.intent}|${params.entityKey}|${params.scope}|${params.language}`,
    );
    return `${this.keyPrefix}:ask:ans:${params.matchId}:c${params.cycle}:s${params.snapshotSeq}:${digest}`;
  }

  private async getRedis(): Promise<Redis | null> {
    const client = this.redisProvider();
    if (!client || client.status !== 'ready') {
      return null;
    }
    return client;
  }

  public async getCachedIntent(key: string): Promise<AskStructuredIntent | null> {
    try {
      const redis = await this.getRedis();
      if (!redis) return null;
      const raw = await redis.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as AskStructuredIntent;
    } catch (err) {
      logger.debug({ err }, 'Ask intent cache get failed; bypassing cache');
      return null;
    }
  }

  public async setCachedIntent(key: string, intent: AskStructuredIntent): Promise<void> {
    try {
      const redis = await this.getRedis();
      if (!redis) return;
      await redis.set(key, JSON.stringify(intent), 'EX', this.intentTtlSeconds);
    } catch (err) {
      logger.debug({ err }, 'Ask intent cache set failed');
    }
  }

  public async getCachedAnswer(key: string): Promise<AskQuestionResponse | null> {
    try {
      const redis = await this.getRedis();
      if (!redis) return null;
      const raw = await redis.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as AskQuestionResponse;
    } catch (err) {
      logger.debug({ err }, 'Ask answer cache get failed; bypassing cache');
      return null;
    }
  }

  public async setCachedAnswer(key: string, response: AskQuestionResponse): Promise<void> {
    try {
      const redis = await this.getRedis();
      if (!redis) return;
      await redis.set(key, JSON.stringify(response), 'EX', this.answerTtlSeconds);
    } catch (err) {
      logger.debug({ err }, 'Ask answer cache set failed');
    }
  }
}
