import os from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  claimPendingCommentaryGeneratedOutboxEvents,
  claimPendingCommentaryRequestOutboxEvents,
  markOutboxEventPublished,
  scheduleOutboxEventRetry,
  type ClaimedOutboxEvent,
} from '@krikbuzz/database';
import type pino from 'pino';
import type { CommentaryMetricsService } from '../services/commentary-metrics.service.js';
import type { RealtimeEventPublisher } from '../services/event-publisher.js';

export interface CommentaryEnqueueTarget {
  enqueueDelivery(params: {
    ballId: string;
    matchId: string;
    seq: number;
    revision?: number;
    priority?: number;
  }): Promise<string>;
}

export interface CommentaryOutboxStore {
  claimRequested(params: {
    workerId: string;
    batchSize: number;
    leaseMs: number;
  }): Promise<ClaimedOutboxEvent[]>;
  claimGenerated(params: {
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

const defaultStore: CommentaryOutboxStore = {
  claimRequested: (params) => claimPendingCommentaryRequestOutboxEvents(params),
  claimGenerated: (params) => claimPendingCommentaryGeneratedOutboxEvents(params),
  markPublished: (eventId, workerId) => markOutboxEventPublished(eventId, workerId),
  scheduleRetry: (params) => scheduleOutboxEventRetry(params),
};

export class CommentaryOutboxProcessor {
  public readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly store: CommentaryOutboxStore;
  private readonly queue: CommentaryEnqueueTarget;
  private readonly metrics: CommentaryMetricsService | undefined;
  private readonly logger: pino.Logger;

  private running = false;
  private inFlight = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private activeDrain: Promise<void> | null = null;

  constructor(options: {
    workerId?: string;
    pollIntervalMs?: number;
    batchSize?: number;
    leaseMs?: number;
    maxRetryDelayMs?: number;
    store?: CommentaryOutboxStore;
    queue: CommentaryEnqueueTarget;
    metrics?: CommentaryMetricsService;
    logger: pino.Logger;
  }) {
    this.workerId =
      options.workerId ?? `cmdreq:${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
    this.pollIntervalMs = options.pollIntervalMs ?? 75;
    this.batchSize = options.batchSize ?? 25;
    this.leaseMs = options.leaseMs ?? 10_000;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;
    this.store = options.store ?? defaultStore;
    this.queue = options.queue;
    this.metrics = options.metrics;
    this.logger = options.logger;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.scheduleNext(0);
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.activeDrain) {
      await this.activeDrain;
    }
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.activeDrain = this.tick().finally(() => {
        this.activeDrain = null;
        if (this.running) {
          this.scheduleNext(this.pollIntervalMs);
        }
      });
    }, delayMs);
    this.timer.unref();
  }

  public async enqueueBatchOnce(): Promise<number> {
    const claimed = await this.store.claimRequested({
      workerId: this.workerId,
      batchSize: this.batchSize,
      leaseMs: this.leaseMs,
    });

    for (const row of claimed) {
      try {
        const payload =
          row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
            ? (row.payload as Record<string, unknown>)
            : {};
        const ballId =
          typeof payload['ballId'] === 'string' && payload['ballId'].length > 0
            ? payload['ballId']
            : row.aggregateId;
        const seq =
          typeof payload['seq'] === 'number'
            ? payload['seq']
            : row.seq !== null
              ? Number(row.seq)
              : 0;

        if (!ballId || !Number.isSafeInteger(seq) || seq <= 0) {
          await this.store.markPublished(row.id, this.workerId);
          continue;
        }

        await this.queue.enqueueDelivery({
          ballId,
          matchId: row.matchId,
          seq,
          priority: 1,
        });
        this.metrics?.recordEnqueued();
        await this.store.markPublished(row.id, this.workerId);
      } catch (err) {
        const delay = Math.min(
          this.maxRetryDelayMs,
          250 * Math.pow(2, Math.max(0, row.attempts - 1)),
        );
        await this.store.scheduleRetry({
          eventId: row.id,
          workerId: this.workerId,
          errorMessage: err instanceof Error ? err.message : String(err),
          retryDelayMs: delay,
        });
      }
    }

    return claimed.length;
  }

  private async tick(): Promise<void> {
    if (!this.running || this.inFlight) return;
    this.inFlight = true;
    try {
      let processed = await this.enqueueBatchOnce();
      while (this.running && processed >= this.batchSize) {
        processed = await this.enqueueBatchOnce();
      }
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'CommentaryOutboxProcessor sweep failed',
      );
    } finally {
      this.inFlight = false;
    }
  }
}

export class CommentaryGeneratedOutboxProcessor {
  public readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly store: CommentaryOutboxStore;
  private readonly publisher: RealtimeEventPublisher;
  private readonly logger: pino.Logger;

  private running = false;
  private inFlight = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private activeDrain: Promise<void> | null = null;

  constructor(options: {
    workerId?: string;
    pollIntervalMs?: number;
    batchSize?: number;
    leaseMs?: number;
    maxRetryDelayMs?: number;
    store?: CommentaryOutboxStore;
    publisher: RealtimeEventPublisher;
    logger: pino.Logger;
  }) {
    this.workerId =
      options.workerId ?? `cmdgen:${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
    this.pollIntervalMs = options.pollIntervalMs ?? 60;
    this.batchSize = options.batchSize ?? 50;
    this.leaseMs = options.leaseMs ?? 10_000;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;
    this.store = options.store ?? defaultStore;
    this.publisher = options.publisher;
    this.logger = options.logger;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.scheduleNext(0);
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.activeDrain) {
      await this.activeDrain;
    }
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.activeDrain = this.tick().finally(() => {
        this.activeDrain = null;
        if (this.running) {
          this.scheduleNext(this.pollIntervalMs);
        }
      });
    }, delayMs);
    this.timer.unref();
  }

  public async dispatchOnce(): Promise<number> {
    const claimed = await this.store.claimGenerated({
      workerId: this.workerId,
      batchSize: this.batchSize,
      leaseMs: this.leaseMs,
    });

    for (const row of claimed) {
      try {
        await this.publisher.publishOutboxEvent(row);
        await this.store.markPublished(row.id, this.workerId);
      } catch (err) {
        const delay = Math.min(
          this.maxRetryDelayMs,
          250 * Math.pow(2, Math.max(0, row.attempts - 1)),
        );
        await this.store.scheduleRetry({
          eventId: row.id,
          workerId: this.workerId,
          errorMessage: err instanceof Error ? err.message : String(err),
          retryDelayMs: delay,
        });
      }
    }

    return claimed.length;
  }

  private async tick(): Promise<void> {
    if (!this.running || this.inFlight) return;
    this.inFlight = true;
    try {
      let processed = await this.dispatchOnce();
      while (this.running && processed >= this.batchSize) {
        processed = await this.dispatchOnce();
      }
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'CommentaryGeneratedOutboxProcessor sweep failed',
      );
    } finally {
      this.inFlight = false;
    }
  }
}
