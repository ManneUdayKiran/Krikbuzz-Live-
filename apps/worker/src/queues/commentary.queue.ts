import { DEFAULT_COMMENTARY_QUEUE_NAME } from '@krikbuzz/shared';
import { Queue, type ConnectionOptions, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import type pino from 'pino';

export interface CommentaryJobData {
  ballId: string;
  matchId: string;
  seq: number;
  allowFallbackUpgrade?: boolean;
}

export interface CommentaryQueueConfig {
  redisUrl: string;
  queueName?: string;
  attempts: number;
  backoffMs: number;
  logger: pino.Logger;
}

/**
 * Deterministic colon-free BullMQ job ID (BullMQ forbids ":" in custom jobId).
 * Incorporates revision when recovering/upgrading so completed jobs do not block retries.
 */
export function buildCommentaryBullJobId(ballId: string, revision?: number): string {
  return revision && revision > 0 ? `commentary-${ballId}-v${revision}` : `commentary-${ballId}`;
}

export function createBullMqRedisConnection(redisUrl: string): Redis {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    connectTimeout: 5000,
    retryStrategy: (times: number) => Math.min(times * 250, 5000),
  });
}

export class CommentaryQueueManager {
  public readonly queueName: string;
  private readonly connection: Redis;
  private readonly queue: Queue<CommentaryJobData>;
  private readonly defaultJobOptions: JobsOptions;
  private readonly logger: pino.Logger;

  constructor(config: CommentaryQueueConfig) {
    this.queueName = config.queueName ?? DEFAULT_COMMENTARY_QUEUE_NAME;
    this.logger = config.logger;
    this.connection = createBullMqRedisConnection(config.redisUrl);
    this.connection.on('error', (err: Error) => {
      this.logger.warn({ err: err.message }, 'BullMQ commentary queue Redis error');
    });

    this.defaultJobOptions = {
      attempts: Math.max(1, config.attempts),
      backoff: {
        type: 'exponential',
        delay: Math.max(100, config.backoffMs),
      },
      removeOnComplete: {
        age: 3600,
        count: 1000,
      },
      removeOnFail: {
        age: 86_400,
        count: 500,
      },
    };

    this.queue = new Queue<CommentaryJobData>(this.queueName, {
      connection: this.connection as unknown as ConnectionOptions,
      defaultJobOptions: this.defaultJobOptions,
    });
  }

  public async enqueueDelivery(params: {
    ballId: string;
    matchId: string;
    seq: number;
    revision?: number;
    priority?: number;
    allowFallbackUpgrade?: boolean;
  }): Promise<string> {
    const jobId = buildCommentaryBullJobId(params.ballId, params.revision);
    const job = await this.queue.add(
      'generate-ball-commentary',
      {
        ballId: params.ballId,
        matchId: params.matchId,
        seq: params.seq,
        ...(params.allowFallbackUpgrade ? { allowFallbackUpgrade: true } : {}),
      },
      {
        ...this.defaultJobOptions,
        jobId,
        ...(params.priority !== undefined ? { priority: params.priority } : {}),
      },
    );
    return job.id ?? jobId;
  }

  public async getQueueCounts(): Promise<{
    waiting: number;
    active: number;
    delayed: number;
    failed: number;
  }> {
    const counts = await this.queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
    return {
      waiting: counts['waiting'] ?? 0,
      active: counts['active'] ?? 0,
      delayed: counts['delayed'] ?? 0,
      failed: counts['failed'] ?? 0,
    };
  }

  public async close(): Promise<void> {
    await this.queue.close();
    try {
      if (this.connection.status === 'ready' || this.connection.status === 'connecting') {
        await this.connection.quit();
      } else {
        this.connection.disconnect();
      }
    } catch {
      this.connection.disconnect();
    }
  }
}
