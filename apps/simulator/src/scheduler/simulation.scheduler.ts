import {
  executeTransactionalDelivery,
  MatchStateCorruptedError,
  prisma,
  type PrismaClient,
} from '@krikbuzz/database';
import { logger } from '../config/logger.js';

export interface SimulationSchedulerConfig {
  matchIds: string[];
  defaultIntervalMs: number;
  maxRetries: number;
  client?: PrismaClient;
}

export class SimulationScheduler {
  private readonly matchIds: string[];
  private readonly defaultIntervalMs: number;
  private readonly maxRetries: number;
  private readonly client: PrismaClient;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly inFlight = new Map<string, Promise<void>>();
  private readonly lastDeliveryTimes = new Map<string, number>();
  private stopped = false;

  constructor(config: SimulationSchedulerConfig) {
    this.matchIds = config.matchIds;
    this.defaultIntervalMs = config.defaultIntervalMs;
    this.maxRetries = config.maxRetries;
    this.client = config.client ?? prisma;
  }

  public start(): void {
    this.stopped = false;
    for (const matchId of this.matchIds) {
      this.scheduleNext(matchId, 0);
    }
  }

  private scheduleNext(matchId: string, delayMs: number): void {
    if (this.stopped) {
      return;
    }

    const existing = this.timers.get(matchId);
    if (existing) {
      clearTimeout(existing);
    }

    const safeDelay = Math.max(50, delayMs);
    const timer = setTimeout(() => {
      const task = this.runTick(matchId).finally(() => {
        this.inFlight.delete(matchId);
      });
      this.inFlight.set(matchId, task);
    }, safeDelay);

    this.timers.set(matchId, timer);
  }

  private async runTick(matchId: string): Promise<void> {
    if (this.stopped) {
      return;
    }

    const tickStartedAt = Date.now();
    let nextDelayMs = this.defaultIntervalMs;

    try {
      const result = await executeTransactionalDelivery({
        matchId,
        mode: 'scheduled',
        maxRetries: this.maxRetries,
        client: this.client,
      });

      if (result.status === 'skipped') {
        logger.debug(
          {
            matchId,
            reason: result.reason,
          },
          'Scheduled tick skipped because not due',
        );

        if (result.reason === 'NOT_DUE' && result.nextDeliveryAt) {
          const remaining = result.nextDeliveryAt.getTime() - Date.now();
          nextDelayMs = Math.min(this.defaultIntervalMs, Math.max(100, remaining));
        } else {
          nextDelayMs = this.defaultIntervalMs;
        }
      } else {
        const now = Date.now();
        const prevDeliveryAt = this.lastDeliveryTimes.get(matchId);
        const intervalSincePreviousDeliveryMs =
          prevDeliveryAt !== undefined ? now - prevDeliveryAt : null;
        this.lastDeliveryTimes.set(matchId, now);

        const seqNum = Number(result.seq);
        logger.info(
          {
            matchId: result.matchId,
            cycleNumber: result.cycleNumber,
            inningsNumber: result.inningsNumber,
            overNumber: result.overNumber,
            deliveryNumber: result.ballEvent.deliveryNumber,
            seq: seqNum,
            score: `${result.ballEvent.score.runs}/${result.ballEvent.score.wickets} (${result.ballEvent.score.overs})`,
            transactionDurationMs: result.transactionDurationMs,
            intervalSincePreviousDeliveryMs,
            retryCount: result.retryCount,
          },
          'Delivery committed',
        );

        for (const eventType of result.engineResult.events) {
          if (eventType === 'OVER_COMPLETED') {
            logger.info({ matchId, overNumber: result.overNumber, eventType }, 'Over completed');
          } else if (eventType === 'INNINGS_COMPLETED') {
            logger.info(
              { matchId, inningsNumber: result.inningsNumber, eventType },
              'Innings completed',
            );
          } else if (eventType === 'MATCH_COMPLETED') {
            logger.info(
              {
                matchId,
                cycleNumber: result.cycleNumber,
                result: result.engineResult.matchResult?.resultDescription,
                eventType,
              },
              'Match completed and new cycle created',
            );
          }
        }

        const elapsed = Date.now() - tickStartedAt;
        // Self-adjust deadline so cadence stays near target interval without burst catch-up.
        nextDelayMs = Math.max(50, this.defaultIntervalMs - elapsed);
      }
    } catch (error) {
      if (error instanceof MatchStateCorruptedError) {
        logger.error({ matchId, err: error.message }, 'Inconsistent stored match state detected');
      } else {
        logger.error(
          {
            matchId,
            err: error instanceof Error ? error.message : String(error),
          },
          'Database transaction rolled back during scheduled delivery',
        );
      }
      nextDelayMs = Math.min(3000, this.defaultIntervalMs);
    }

    if (!this.stopped) {
      this.scheduleNext(matchId, nextDelayMs);
    }
  }

  public async stop(): Promise<void> {
    this.stopped = true;
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    await Promise.allSettled([...this.inFlight.values()]);
  }
}
