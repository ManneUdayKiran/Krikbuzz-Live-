import {
  findCommentariesInRange,
  getCommentaryCoverageStats,
  prisma,
  type PrismaClient,
} from '@krikbuzz/database';
import {
  DEFAULT_COMMENTARY_QUEUE_NAME,
  type CommentaryAdminMetricsResponse,
  type CommentaryRangeResponse,
} from '@krikbuzz/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';

export interface CommentaryReadStore {
  findCommentariesInRange(params: {
    matchId: string;
    fromSeq: number;
    toSeq: number;
  }): Promise<{ matchExists: boolean; items: CommentaryRangeResponse['commentaries'] }>;
}

const defaultReadStore: CommentaryReadStore = {
  findCommentariesInRange: (params) => findCommentariesInRange(params),
};

export class CommentaryService {
  private readonly store: CommentaryReadStore;
  private readonly db: PrismaClient;

  constructor(store: CommentaryReadStore = defaultReadStore, db: PrismaClient = prisma) {
    this.store = store;
    this.db = db;
  }

  public async getCommentariesInRange(params: {
    matchId: string;
    fromSeq: number;
    toSeq: number;
  }): Promise<CommentaryRangeResponse> {
    const result = await this.store.findCommentariesInRange(params);
    if (!result.matchExists) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" not found`);
    }

    return {
      matchId: params.matchId,
      commentaries: result.items,
    };
  }

  private async probeQueueDepth(): Promise<number | null> {
    const env = getEnv();
    if (!env.REDIS_URL) {
      return null;
    }

    const probe = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 1000,
      commandTimeout: 1000,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    probe.on('error', () => {});

    try {
      await probe.connect();
      const q = new Queue(DEFAULT_COMMENTARY_QUEUE_NAME, {
        connection: probe as never,
      });
      try {
        const counts = await q.getJobCounts('waiting', 'active', 'delayed');
        return (counts['waiting'] ?? 0) + (counts['active'] ?? 0) + (counts['delayed'] ?? 0);
      } finally {
        await q.close().catch(() => {});
      }
    } catch {
      return null;
    } finally {
      probe.disconnect();
    }
  }

  public async getAdminMetrics(): Promise<CommentaryAdminMetricsResponse> {
    const env = getEnv();
    const demoMatch = await this.db.match.findUnique({
      where: { id: env.DEMO_MATCH_ID },
      select: { id: true, currentCycleId: true },
    });

    const [overall, demoStats, cycleStats, queueDepth] = await Promise.all([
      getCommentaryCoverageStats({ client: this.db }),
      demoMatch
        ? getCommentaryCoverageStats({ matchId: demoMatch.id, client: this.db })
        : Promise.resolve(null),
      demoMatch?.currentCycleId
        ? getCommentaryCoverageStats({
            matchId: demoMatch.id,
            cycleId: demoMatch.currentCycleId,
            client: this.db,
          })
        : Promise.resolve(null),
      this.probeQueueDepth(),
    ]);

    const providerConfigured = Boolean(env.GROQ_API_KEY);
    return {
      model: env.GROQ_COMMENTARY_MODEL,
      enabled: env.COMMENTARY_ENABLED,
      providerConfigured,
      coverage: {
        overall: overall.stats,
        demoMatch: demoStats?.stats ?? null,
        currentCycle: cycleStats?.stats ?? null,
      },
      operations: {
        totalRequests: overall.stats.aiCompletedCount + overall.stats.fallbackCount,
        enqueuedJobs: overall.stats.totalCommittedDeliveries,
        succeededAiLines: overall.stats.aiCompletedCount,
        fallbackLines: overall.stats.fallbackCount,
        failedJobs: overall.stats.failedCount,
        retryAttempts: 0,
        validationFailures: 0,
        providerTimeouts: 0,
        rateLimitResponses: 0,
        recoveryCount: 0,
        circuitState: 'CLOSED',
        queueDepth,
        oldestPendingAgeMs: overall.oldestPendingAgeMs,
        averageProviderLatencyMs: 0,
        p50ProviderLatencyMs: 0,
        p95ProviderLatencyMs: 0,
        p99ProviderLatencyMs: 0,
        averageDeliveryToCommentaryMs: 0,
        totalInputTokens: overall.totalInputTokens,
        totalOutputTokens: overall.totalOutputTokens,
      },
      note: providerConfigured
        ? 'Live AI commentary metrics reflect persisted PostgreSQL Ball commentary state and BullMQ Redis depth; in-process worker counters are logged by the worker process.'
        : 'GROQ_API_KEY is not configured; live deliveries operate using deterministic template fallback.',
    };
  }
}

export const commentaryService = new CommentaryService();
