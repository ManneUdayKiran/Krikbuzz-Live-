import os from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  claimPendingChatOutboxEvents,
  markOutboxEventPublished,
  scheduleOutboxEventRetry,
  type ClaimedOutboxEvent,
} from '@krikbuzz/database';
import type pino from 'pino';
import type { RealtimeEventPublisher } from '../services/event-publisher.js';

export interface ChatOutboxStore {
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

const defaultStore: ChatOutboxStore = {
  claimPending: (params) => claimPendingChatOutboxEvents(params),
  markPublished: (eventId, workerId) => markOutboxEventPublished(eventId, workerId),
  scheduleRetry: (params) => scheduleOutboxEventRetry(params),
};

export interface ChatOutboxProcessorOptions {
  workerId?: string;
  pollIntervalMs?: number;
  batchSize?: number;
  leaseMs?: number;
  maxRetryDelayMs?: number;
  store?: ChatOutboxStore;
  publisher: RealtimeEventPublisher;
  logger: pino.Logger;
}

/**
 * Dedicated CHAT_APPROVED outbox dispatcher so bursts of approved fan chat messages
 * never consume batch slots reserved for latency-critical BALL_CREATED events.
 */
export class ChatOutboxProcessor {
  public readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly store: ChatOutboxStore;
  private readonly publisher: RealtimeEventPublisher;
  private readonly logger: pino.Logger;

  private running = false;
  private inFlight = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private activeDrain: Promise<void> | null = null;

  constructor(options: ChatOutboxProcessorOptions) {
    this.workerId =
      options.workerId ?? `chat:${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
    this.pollIntervalMs = options.pollIntervalMs ?? 75;
    this.batchSize = options.batchSize ?? 50;
    this.leaseMs = options.leaseMs ?? 10_000;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;
    this.store = options.store ?? defaultStore;
    this.publisher = options.publisher;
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
    if (this.activeDrain) {
      await this.activeDrain;
    }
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
    const claimed = await this.store.claimPending({
      workerId: this.workerId,
      batchSize: this.batchSize,
      leaseMs: this.leaseMs,
    });

    for (const row of claimed) {
      try {
        await this.publisher.publishOutboxEvent(row);
        await this.store.markPublished(row.id, this.workerId);
      } catch (error) {
        const delay = Math.min(
          this.maxRetryDelayMs,
          250 * Math.pow(2, Math.max(0, row.attempts - 1)),
        );
        await this.store.scheduleRetry({
          eventId: row.id,
          workerId: this.workerId,
          errorMessage: error instanceof Error ? error.message : String(error),
          retryDelayMs: delay,
        });
      }
    }

    return claimed.length;
  }

  private async tick(): Promise<void> {
    if (!this.running || this.inFlight) {
      return;
    }
    this.inFlight = true;
    try {
      let processed = await this.dispatchOnce();
      while (this.running && processed >= this.batchSize) {
        processed = await this.dispatchOnce();
      }
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : String(error) },
        'ChatOutboxProcessor sweep failed',
      );
    } finally {
      this.inFlight = false;
    }
  }
}
