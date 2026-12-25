import os from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  claimPendingSummaryGeneratedOutboxEvents,
  claimPendingSummaryRequestOutboxEvents,
  markOutboxEventPublished,
  resolveInningsIdForSummaryRequest,
  scheduleOutboxEventRetry,
  type ClaimedOutboxEvent,
} from '@krikbuzz/database';
import type pino from 'pino';
import type { RealtimeEventPublisher } from '../services/event-publisher.js';
import type { SummaryMetricsService } from '../services/summary-metrics.service.js';

export interface SummaryEnqueueTarget {
  enqueueInningsSummary(params: {
    inningsId: string;
    matchId: string;
    cycle: number;
    innings: number;
    allowUpgradeFallback?: boolean;
  }): Promise<string>;
}

export class SummaryOutboxProcessor {
  public readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly queue: SummaryEnqueueTarget;
  private readonly metrics: SummaryMetricsService | undefined;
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
    queue: SummaryEnqueueTarget;
    metrics?: SummaryMetricsService;
    logger: pino.Logger;
  }) {
    this.workerId =
      options.workerId ?? `sumreq:${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
    this.pollIntervalMs = options.pollIntervalMs ?? 120;
    this.batchSize = options.batchSize ?? 15;
    this.leaseMs = options.leaseMs ?? 10_000;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;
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
      const rows = await claimPendingSummaryRequestOutboxEvents({
        workerId: this.workerId,
        batchSize: this.batchSize,
        leaseMs: this.leaseMs,
      });

      for (const row of rows) {
        await this.processRow(row);
      }
      return rows.length;
    } catch (err) {
      this.logger.error({ err }, 'SummaryOutboxProcessor poll failed');
      return 0;
    } finally {
      this.inFlight = false;
    }
  }

  private async processRow(row: ClaimedOutboxEvent): Promise<void> {
    const payload =
      row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : {};
    const cycle = typeof payload['cycle'] === 'number' ? payload['cycle'] : 1;
    const innings = typeof payload['innings'] === 'number' ? payload['innings'] : 1;
    let inningsId =
      typeof payload['inningsId'] === 'string' && payload['inningsId'].length > 0
        ? payload['inningsId']
        : null;

    try {
      if (!inningsId) {
        inningsId = await resolveInningsIdForSummaryRequest({
          matchId: row.matchId,
          cycleNumber: cycle,
          inningsNumber: innings,
        });
      }
      if (!inningsId) {
        throw new Error(`Unable to resolve completed inningsId for ${row.aggregateId}`);
      }

      await this.queue.enqueueInningsSummary({
        inningsId,
        matchId: row.matchId,
        cycle,
        innings,
      });
      this.metrics?.recordRequested();
      await markOutboxEventPublished(row.id, this.workerId);
    } catch (err) {
      const retryDelayMs = Math.min(
        this.maxRetryDelayMs,
        150 * Math.pow(2, Math.max(0, row.attempts - 1)),
      );
      await scheduleOutboxEventRetry({
        eventId: row.id,
        workerId: this.workerId,
        errorMessage: err instanceof Error ? err.message : 'Summary enqueue error',
        retryDelayMs,
      });
    }
  }
}

export class SummaryGeneratedOutboxProcessor {
  public readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxRetryDelayMs: number;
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
    publisher: RealtimeEventPublisher;
    logger: pino.Logger;
  }) {
    this.workerId =
      options.workerId ?? `sumgen:${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
    this.pollIntervalMs = options.pollIntervalMs ?? 80;
    this.batchSize = options.batchSize ?? 25;
    this.leaseMs = options.leaseMs ?? 10_000;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;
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
      const rows = await claimPendingSummaryGeneratedOutboxEvents({
        workerId: this.workerId,
        batchSize: this.batchSize,
        leaseMs: this.leaseMs,
      });

      for (const row of rows) {
        try {
          await this.publisher.publishOutboxEvent(row);
          await markOutboxEventPublished(row.id, this.workerId);
        } catch (err) {
          const retryDelayMs = Math.min(
            this.maxRetryDelayMs,
            100 * Math.pow(2, Math.max(0, row.attempts - 1)),
          );
          await scheduleOutboxEventRetry({
            eventId: row.id,
            workerId: this.workerId,
            errorMessage: err instanceof Error ? err.message : 'Summary publish failed',
            retryDelayMs,
          });
        }
      }
      return rows.length;
    } catch (err) {
      this.logger.error({ err }, 'SummaryGeneratedOutboxProcessor poll failed');
      return 0;
    } finally {
      this.inFlight = false;
    }
  }
}
