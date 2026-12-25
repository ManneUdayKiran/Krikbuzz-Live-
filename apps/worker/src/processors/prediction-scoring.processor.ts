import os from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  claimPendingPredictionOutboxEvents,
  markOutboxEventPublished,
  prisma,
  scheduleOutboxEventRetry,
  scoreCompletedOverPredictionsTransactional,
  voidIncompleteAndUnstartedOversTransactional,
  type ClaimedOutboxEvent,
} from '@krikbuzz/database';
import type pino from 'pino';

export interface PredictionProcessorStore {
  claimPending(params: {
    workerId: string;
    batchSize: number;
    leaseMs: number;
  }): Promise<ClaimedOutboxEvent[]>;
  scoreOver(overId: string): Promise<{ alreadyScored: boolean; scoredCount: number }>;
  voidInningsOvers(params: {
    inningsId: string;
    overId?: string | undefined;
    reason: string;
  }): Promise<{ voidedCount: number }>;
  resolveOverId(params: {
    matchId: string;
    cycle: number;
    innings: number;
    over: number;
  }): Promise<string | null>;
  resolveInningsId(params: {
    matchId: string;
    cycle: number;
    innings: number;
  }): Promise<string | null>;
  markPublished(eventId: string, workerId: string): Promise<boolean>;
  scheduleRetry(params: {
    eventId: string;
    workerId: string;
    errorMessage: string;
    retryDelayMs: number;
  }): Promise<boolean>;
}

export class PrismaPredictionOutboxStore implements PredictionProcessorStore {
  public async claimPending(params: {
    workerId: string;
    batchSize: number;
    leaseMs: number;
  }): Promise<ClaimedOutboxEvent[]> {
    return claimPendingPredictionOutboxEvents(params);
  }

  public async scoreOver(overId: string): Promise<{ alreadyScored: boolean; scoredCount: number }> {
    const res = await scoreCompletedOverPredictionsTransactional({ overId });
    return { alreadyScored: res.alreadyScored, scoredCount: res.scoredCount };
  }

  public async voidInningsOvers(params: {
    inningsId: string;
    overId?: string | undefined;
    reason: string;
  }): Promise<{ voidedCount: number }> {
    return voidIncompleteAndUnstartedOversTransactional(params);
  }

  public async resolveOverId(params: {
    matchId: string;
    cycle: number;
    innings: number;
    over: number;
  }): Promise<string | null> {
    const row = await prisma.over.findFirst({
      where: {
        matchId: params.matchId,
        overNumber: params.over,
        innings: {
          inningsNumber: params.innings,
          cycle: { cycleNumber: params.cycle },
        },
      },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  public async resolveInningsId(params: {
    matchId: string;
    cycle: number;
    innings: number;
  }): Promise<string | null> {
    const row = await prisma.innings.findFirst({
      where: {
        matchId: params.matchId,
        inningsNumber: params.innings,
        cycle: { cycleNumber: params.cycle },
      },
      select: { id: true },
    });
    return row?.id ?? null;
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

export interface PredictionOutboxProcessorOptions {
  workerId?: string;
  pollIntervalMs?: number;
  batchSize?: number;
  leaseMs: number;
  maxRetryDelayMs: number;
  store?: PredictionProcessorStore;
  logger: pino.Logger;
}

export interface PredictionProcessorTickResult {
  claimedCount: number;
  processedCount: number;
  retriedCount: number;
}

export class PredictionOutboxProcessor {
  public readonly workerId: string;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;
  private readonly leaseMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly store: PredictionProcessorStore;
  private readonly logger: pino.Logger;

  private running = false;
  private inFlightPromise: Promise<PredictionProcessorTickResult> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: PredictionOutboxProcessorOptions) {
    this.workerId =
      options.workerId ?? `pred:${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
    this.pollIntervalMs = options.pollIntervalMs ?? 100;
    this.batchSize = options.batchSize ?? 25;
    this.leaseMs = options.leaseMs;
    this.maxRetryDelayMs = options.maxRetryDelayMs;
    this.store = options.store ?? new PrismaPredictionOutboxStore();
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
      const res = await this.runOnce();
      if (res.claimedCount >= this.batchSize) {
        nextDelay = 0;
      }
    } catch (err) {
      this.logger.warn(
        { workerId: this.workerId, err: err instanceof Error ? err.message : String(err) },
        'Prediction processor cycle failed; backing off briefly',
      );
      nextDelay = Math.max(this.pollIntervalMs, 500);
    } finally {
      this.scheduleNext(nextDelay);
    }
  }

  public async runOnce(): Promise<PredictionProcessorTickResult> {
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

  private computeRetryDelayMs(attempts: number): number {
    const exponent = Math.max(0, Math.min(attempts - 1, 10));
    return Math.min(this.maxRetryDelayMs, 150 * 2 ** exponent);
  }

  private async executeTick(): Promise<PredictionProcessorTickResult> {
    const claimed = await this.store.claimPending({
      workerId: this.workerId,
      batchSize: this.batchSize,
      leaseMs: this.leaseMs,
    });

    if (claimed.length === 0) {
      return { claimedCount: 0, processedCount: 0, retriedCount: 0 };
    }

    let processedCount = 0;
    let retriedCount = 0;

    for (const row of claimed) {
      try {
        const payload =
          row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
            ? (row.payload as Record<string, unknown>)
            : {};

        if (row.eventType === 'PREDICTION_SCORING_REQUESTED') {
          let overId = typeof payload['overId'] === 'string' ? payload['overId'] : null;
          if (
            !overId &&
            typeof payload['cycle'] === 'number' &&
            typeof payload['innings'] === 'number' &&
            typeof payload['over'] === 'number'
          ) {
            overId = await this.store.resolveOverId({
              matchId: row.matchId,
              cycle: payload['cycle'],
              innings: payload['innings'],
              over: payload['over'],
            });
          }

          if (!overId) {
            throw new Error(
              `Missing overId on PREDICTION_SCORING_REQUESTED outbox event ${row.id}`,
            );
          }

          await this.store.scoreOver(overId);
        } else if (row.eventType === 'PREDICTION_VOID_REQUESTED') {
          let inningsId = typeof payload['inningsId'] === 'string' ? payload['inningsId'] : null;
          const overId = typeof payload['overId'] === 'string' ? payload['overId'] : undefined;
          const reason =
            typeof payload['reason'] === 'string' ? payload['reason'] : 'INNINGS_ENDED_EARLY';

          if (
            !inningsId &&
            typeof payload['cycle'] === 'number' &&
            typeof payload['innings'] === 'number'
          ) {
            inningsId = await this.store.resolveInningsId({
              matchId: row.matchId,
              cycle: payload['cycle'],
              innings: payload['innings'],
            });
          }

          if (inningsId) {
            await this.store.voidInningsOvers({ inningsId, overId, reason });
          }
        }

        const owned = await this.store.markPublished(row.id, this.workerId);
        if (owned) {
          processedCount += 1;
        }
      } catch (err) {
        retriedCount += 1;
        const message = err instanceof Error ? err.message : String(err);
        const retryDelayMs = this.computeRetryDelayMs(row.attempts);

        await this.store
          .scheduleRetry({
            eventId: row.id,
            workerId: this.workerId,
            errorMessage: message,
            retryDelayMs,
          })
          .catch(() => undefined);

        this.logger.warn(
          {
            eventId: row.id,
            eventType: row.eventType,
            attempts: row.attempts,
            retryDelayMs,
            err: message,
          },
          'Prediction processor failed handling event; scheduled retry',
        );
      }
    }

    return { claimedCount: claimed.length, processedCount, retriedCount };
  }
}
