import os from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  claimPendingWicketNotificationOutboxEvents,
  markOutboxEventPublished,
  scheduleOutboxEventRetry,
  type ClaimedOutboxEvent,
} from '@krikbuzz/database';
import type pino from 'pino';
import type { PushMetricsService } from '../services/push-metrics.service.js';

export interface WicketPushEnqueueTarget {
  enqueueWicketNotification(params: {
    ballId: string;
    matchId: string;
    seq: number;
  }): Promise<string>;
}

export interface WicketOutboxStore {
  claimWicketRequests(params: {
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

const defaultStore: WicketOutboxStore = {
  claimWicketRequests: (p) => claimPendingWicketNotificationOutboxEvents(p),
  markPublished: (id, wid) => markOutboxEventPublished(id, wid),
  scheduleRetry: (p) => scheduleOutboxEventRetry(p),
};

export class WicketNotificationOutboxProcessor {
  public readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly store: WicketOutboxStore;
  private readonly queue: WicketPushEnqueueTarget;
  private readonly metrics: PushMetricsService | undefined;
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
    store?: WicketOutboxStore;
    queue: WicketPushEnqueueTarget;
    metrics?: PushMetricsService;
    logger: pino.Logger;
  }) {
    this.workerId =
      options.workerId ?? `pushreq:${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
    this.pollIntervalMs = options.pollIntervalMs ?? 80;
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
      this.activeDrain = this.pollOnce()
        .then(() => undefined)
        .finally(() => {
          this.activeDrain = null;
          if (this.running) this.scheduleNext(this.pollIntervalMs);
        });
    }, delayMs);
    this.timer.unref();
  }

  public async pollOnce(): Promise<number> {
    if (this.inFlight) return 0;
    this.inFlight = true;
    try {
      const rows = await this.store.claimWicketRequests({
        workerId: this.workerId,
        batchSize: this.batchSize,
        leaseMs: this.leaseMs,
      });

      for (const row of rows) {
        const seq = row.seq !== null ? Number(row.seq) : 0;
        try {
          await this.queue.enqueueWicketNotification({
            ballId: row.aggregateId,
            matchId: row.matchId,
            seq,
          });
          this.metrics?.recordRequested();
          await this.store.markPublished(row.id, this.workerId);
        } catch (err) {
          const retryDelayMs = Math.min(
            this.maxRetryDelayMs,
            150 * Math.pow(2, Math.max(0, row.attempts - 1)),
          );
          await this.store.scheduleRetry({
            eventId: row.id,
            workerId: this.workerId,
            errorMessage: err instanceof Error ? err.message : 'Wicket push enqueue failure',
            retryDelayMs,
          });
        }
      }
      return rows.length;
    } catch (err) {
      this.logger.error({ err }, 'WicketNotificationOutboxProcessor poll failed');
      return 0;
    } finally {
      this.inFlight = false;
    }
  }
}
