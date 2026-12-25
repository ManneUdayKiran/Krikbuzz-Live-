import { DEFAULT_SUMMARY_QUEUE_NAME } from '@krikbuzz/shared';
import { Queue } from 'bullmq';
import type pino from 'pino';
import { createBullMqRedisConnection } from './commentary.queue.js';

export interface SummaryJobData {
  inningsId: string;
  matchId: string;
  cycle: number;
  innings: number;
  allowUpgradeFallback?: boolean;
}

export class SummaryQueueManager {
  public readonly queue: Queue<SummaryJobData, void, string>;
  private readonly logger: pino.Logger;

  constructor(options: {
    redisUrl: string;
    attempts?: number;
    backoffMs?: number;
    logger: pino.Logger;
  }) {
    this.logger = options.logger;
    const connection = createBullMqRedisConnection(options.redisUrl);

    this.queue = new Queue<SummaryJobData, void, string>(DEFAULT_SUMMARY_QUEUE_NAME, {
      connection,
      defaultJobOptions: {
        attempts: options.attempts ?? 3,
        backoff: {
          type: 'exponential',
          delay: options.backoffMs ?? 2000,
        },
        removeOnComplete: { age: 3600, count: 500 },
        removeOnFail: { age: 86_400, count: 500 },
      },
    });
  }

  public async enqueueInningsSummary(params: SummaryJobData): Promise<string> {
    // BullMQ prohibits ':' inside custom job IDs; encode deterministically using '-'
    const jobId = `summary-${params.inningsId}`;
    const job = await this.queue.add('generate-summary', params, { jobId });
    return job.id ?? jobId;
  }

  public async close(): Promise<void> {
    await this.queue.close();
    this.logger.info('Summary BullMQ queue closed');
  }
}
