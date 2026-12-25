import os from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  claimPendingRealtimeOutboxEvents,
  markOutboxEventPublished,
  scheduleOutboxEventRetry,
  type ClaimedOutboxEvent,
} from '@krikbuzz/database';
import type pino from 'pino';
import type { RealtimeEventPublisher } from '../services/event-publisher.js';

export interface OutboxDispatcherStore {
  claimPending(params: {
    workerId: string;
    batchSize: number;
    leaseMs: number;
  }): Promise<ClaimedOutboxEvent[]>;
  markPublished(eventId: string, workerId: string): Promise<boolean>;
  scheduleRetry(params: {
    eventId: string;
    workerId: string;
    errorMessage: string;
    retryDelayMs: number;
  }): Promise<boolean>;
}

export class PrismaOutboxDispatcherStore implements OutboxDispatcherStore {
  public async claimPending(params: {
    workerId: string;
    batchSize: number;
    leaseMs: number;
  }): Promise<ClaimedOutboxEvent[]> {
    return claimPendingRealtimeOutboxEvents(params);
  }

  public async markPublished(eventId: string, workerId: string): Promise<boolean> {
    return markOutboxEventPublished(eventId, workerId);
  }

  public async scheduleRetry(params: {
    eventId: string;
    workerId: string;
    errorMessage: string;
    retryDelayMs: number;
  }): Promise<boolean> {
    return scheduleOutboxEventRetry(params);
  }
}

export interface OutboxDispatcherOptions {
  workerId?: string;
  pollIntervalMs: number;
  batchSize: number;
  leaseMs: number;
  maxRetryDelayMs: number;
  publisher: RealtimeEventPublisher;
  store?: OutboxDispatcherStore;
  logger: pino.Logger;
}

export interface OutboxTickMetrics {
  claimedCount: number;
  publishedCount: number;
  retriedCount: number;
  durationMs: number;
}

export class OutboxDispatcher {
  public readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly publisher: RealtimeEventPublisher;
  private readonly store: OutboxDispatcherStore;
  private readonly logger: pino.Logger;

  private running = false;
  private inFlightPromise: Promise<OutboxTickMetrics> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: OutboxDispatcherOptions) {
    this.workerId =
      options.workerId ?? `${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
    this.pollIntervalMs = options.pollIntervalMs;
    this.batchSize = options.batchSize;
    this.leaseMs = options.leaseMs;
    this.maxRetryDelayMs = options.maxRetryDelayMs;
    this.publisher = options.publisher;
    this.store = options.store ?? new PrismaOutboxDispatcherStore();
    this.logger = options.logger;
  }

  public start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.scheduleNext(0);
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlightPromise) {
      await this.inFlightPromise.catch(() => undefined);
    }
  }

  public computeRetryDelayMs(attempts: number): number {
    const exponent = Math.max(0, Math.min(attempts - 1, 10));
    const baseDelay = 100 * 2 ** exponent;
    return Math.min(this.maxRetryDelayMs, baseDelay);
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) {
      return;
    }
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.loopStep();
    }, delayMs);
    this.timer.unref();
  }

  private async loopStep(): Promise<void> {
    if (!this.running) {
      return;
    }

    let nextDelay = this.pollIntervalMs;
    try {
      const result = await this.runOnce();
      if (result.claimedCount >= this.batchSize) {
        // Drain backlogs immediately without waiting another poll interval.
        nextDelay = 0;
      }
    } catch (err) {
      this.logger.warn(
        {
          workerId: this.workerId,
          err: err instanceof Error ? err.message : String(err),
        },
        'Outbox dispatcher cycle failed; backing off briefly',
      );
      nextDelay = Math.max(this.pollIntervalMs, 500);
    } finally {
      this.scheduleNext(nextDelay);
    }
  }

  public async runOnce(): Promise<OutboxTickMetrics> {
    if (this.inFlightPromise) {
      return this.inFlightPromise;
    }

    const execution = this.executeTick().finally(() => {
      if (this.inFlightPromise === execution) {
        this.inFlightPromise = null;
      }
    });

    this.inFlightPromise = execution;
    return execution;
  }

  private async executeTick(): Promise<OutboxTickMetrics> {
    const startedAt = Date.now();
    const claimed = await this.store.claimPending({
      workerId: this.workerId,
      batchSize: this.batchSize,
      leaseMs: this.leaseMs,
    });

    if (claimed.length === 0) {
      return {
        claimedCount: 0,
        publishedCount: 0,
        retriedCount: 0,
        durationMs: Date.now() - startedAt,
      };
    }

    let publishedCount = 0;
    let retriedCount = 0;

    for (const row of claimed) {
      try {
        await this.publisher.publishOutboxEvent(row);
        const owned = await this.store.markPublished(row.id, this.workerId);
        if (owned) {
          publishedCount += 1;
        } else {
          this.logger.warn(
            {
              eventId: row.id,
              workerId: this.workerId,
              seq: row.seq !== null ? Number(row.seq) : null,
            },
            'Skipped completion because outbox lease ownership was lost',
          );
        }
      } catch (err) {
        retriedCount += 1;
        const retryDelayMs = this.computeRetryDelayMs(row.attempts);
        const message = err instanceof Error ? err.message : String(err);

        try {
          await this.store.scheduleRetry({
            eventId: row.id,
            workerId: this.workerId,
            errorMessage: message,
            retryDelayMs,
          });
        } catch (retryErr) {
          this.logger.error(
            {
              eventId: row.id,
              err: retryErr instanceof Error ? retryErr.message : String(retryErr),
            },
            'Failed to schedule outbox event retry',
          );
        }

        this.logger.warn(
          {
            eventId: row.id,
            matchId: row.matchId,
            eventType: row.eventType,
            attempts: row.attempts,
            retryDelayMs,
            err: message,
          },
          'Failed to publish realtime outbox event to Redis; scheduled retry',
        );
      }
    }

    return {
      claimedCount: claimed.length,
      publishedCount,
      retriedCount,
      durationMs: Date.now() - startedAt,
    };
  }
}
