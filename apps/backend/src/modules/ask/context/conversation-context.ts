import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { getEnv } from '../../../config/env.js';
import { getRedisClient } from '../../../services/redis.js';
import type { AskContextData } from '../ask.types.js';

export interface AskContextStoreOptions {
  redisClientProvider?: () => Redis | null;
  ttlSeconds?: number;
  keyPrefix?: string;
}

const MAX_MEMORY_CONTEXTS = 1000;

export class AskConversationContextStore {
  private readonly redisProvider: () => Redis | null;
  private readonly ttlSeconds: number;
  private readonly keyPrefix: string;
  private readonly memoryFallback = new Map<string, { value: AskContextData; expiresAt: number }>();

  constructor(options: AskContextStoreOptions = {}) {
    const env = getEnv();
    this.redisProvider = options.redisClientProvider ?? getRedisClient;
    this.ttlSeconds = options.ttlSeconds ?? env.ASK_CONTEXT_TTL_SECONDS;
    this.keyPrefix = options.keyPrefix ?? env.REDIS_CHANNEL_PREFIX;
  }

  private buildRedisKey(conversationId: string): string {
    return `${this.keyPrefix}:ask:ctx:${conversationId}`;
  }

  public createConversationId(): string {
    return randomUUID();
  }

  public async getContext(params: {
    conversationId: string;
    ownerKey: string;
    matchId: string;
  }): Promise<AskContextData | null> {
    const key = this.buildRedisKey(params.conversationId);
    let context: AskContextData | null = null;

    const redis = this.redisProvider();
    if (redis && redis.status === 'ready') {
      try {
        const raw = await redis.get(key);
        if (raw) {
          context = JSON.parse(raw) as AskContextData;
        }
      } catch {
        context = null;
      }
    } else {
      const entry = this.memoryFallback.get(key);
      if (entry) {
        if (entry.expiresAt > Date.now()) {
          context = entry.value;
        } else {
          this.memoryFallback.delete(key);
        }
      }
    }

    if (!context) {
      return null;
    }

    // Isolate strictly by owner identity and matchId so accounts/sessions never leak context
    if (context.ownerKey !== params.ownerKey || context.matchId !== params.matchId) {
      return null;
    }

    return context;
  }

  public async saveContext(context: AskContextData): Promise<void> {
    const key = this.buildRedisKey(context.conversationId);
    const redis = this.redisProvider();

    if (redis && redis.status === 'ready') {
      try {
        await redis.set(key, JSON.stringify(context), 'EX', this.ttlSeconds);
        return;
      } catch {
        // fall through to bounded in-memory backup if transient
      }
    }

    if (this.memoryFallback.size >= MAX_MEMORY_CONTEXTS) {
      const firstKey = this.memoryFallback.keys().next().value;
      if (firstKey) {
        this.memoryFallback.delete(firstKey);
      }
    }
    this.memoryFallback.set(key, {
      value: context,
      expiresAt: Date.now() + this.ttlSeconds * 1000,
    });
  }

  public async clearContext(params: {
    conversationId: string;
    ownerKey: string;
  }): Promise<boolean> {
    const key = this.buildRedisKey(params.conversationId);
    const existing = await this.getContext({
      conversationId: params.conversationId,
      ownerKey: params.ownerKey,
      matchId: '',
    }).catch(() => null);

    // Check raw entry owner directly before deleting
    const redis = this.redisProvider();
    if (redis && redis.status === 'ready') {
      try {
        const raw = await redis.get(key);
        if (raw) {
          const parsed = JSON.parse(raw) as AskContextData;
          if (parsed.ownerKey !== params.ownerKey) {
            return false;
          }
          await redis.del(key);
          return true;
        }
      } catch {
        return false;
      }
    }

    const mem = this.memoryFallback.get(key);
    if (mem && mem.value.ownerKey === params.ownerKey) {
      this.memoryFallback.delete(key);
      return true;
    }

    return existing !== null;
  }
}
