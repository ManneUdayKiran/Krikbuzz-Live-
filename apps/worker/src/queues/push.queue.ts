import { DEFAULT_PUSH_QUEUE_NAME } from '@krikbuzz/shared';
import { Queue } from 'bullmq';
import type pino from 'pino';
import { createBullMqRedisConnection } from './commentary.queue.js';

export interface WicketPushJobData {
  ballId: string;
  matchId: string;
  seq: number;
}

export class PushQueueManager {
  public readonly queue: Queue<WicketPushJobData, void, string>;
  private readonly logger: pino.Logger;

  constructor(options: {
    redisUrl: string;
    attempts?: number;
    backoffMs?: number;
    logger: pino.Logger;
  }) {
    this.logger = options.logger;
    const connection = createBullMqRedisConnection(options.redisUrl);

    this.queue = new Queue<WicketPushJobData, void, string>(DEFAULT_PUSH_QUEUE_NAME, {
      connection,
      defaultJobOptions: {
        attempts: options.attempts ?? 3,
        backoff: {
          type: 'exponential',
          delay: options.backoffMs ?? 2000,
        },
        removeOnComplete: { age: 3600, count: 1000 },
        removeOnFail: { age: 86_400, count: 500 },
      },
    });
  }

  public async enqueueWicketNotification(params: WicketPushJobData): Promise<string> {
    // BullMQ forbids ":" inside custom jobId; deterministic wicket-<ballUUID> prevents duplicates
    const jobId = `wicket-${params.ballId}`;
    const job = await this.queue.add('send-wicket-push', params, { jobId });
    return job.id ?? jobId;
  }

  public async close(): Promise<void> {
    await this.queue.close();
    this.logger.info('Wicket push BullMQ queue closed');
  }
}
