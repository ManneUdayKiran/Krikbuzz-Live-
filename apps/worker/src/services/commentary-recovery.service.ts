import { findDeliveriesNeedingCommentaryRecovery } from '@krikbuzz/database';
import type pino from 'pino';
import type { ProviderCapacityService } from './provider-capacity.service.js';

export interface RecoveryQueueTarget {
  enqueueDelivery(params: {
    ballId: string;
    matchId: string;
    seq: number;
    revision?: number;
    priority?: number;
    allowFallbackUpgrade?: boolean;
  }): Promise<string>;
}

/**
 * Bounded periodic background recovery sweeping expired PROCESSING leases, lost queued PENDING/FAILED
 * balls, and eligible FALLBACK lines when provider capacity recovers.
 */
export class CommentaryRecoveryService {
  private readonly queue: RecoveryQueueTarget;
  private readonly capacity: ProviderCapacityService;
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private readonly hasApiKey: boolean;
  private readonly logger: pino.Logger;

  private running = false;
  private inFlight = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private activeSweep: Promise<void> | null = null;
  private sweepCounter = 0;

  constructor(options: {
    queue: RecoveryQueueTarget;
    capacity: ProviderCapacityService;
    intervalMs?: number;
    batchSize?: number;
    hasApiKey: boolean;
    logger: pino.Logger;
  }) {
    this.queue = options.queue;
    this.capacity = options.capacity;
    this.intervalMs = options.intervalMs ?? 30_000;
    this.batchSize = options.batchSize ?? 20;
    this.hasApiKey = options.hasApiKey;
    this.logger = options.logger;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    // Defer initial sweep slightly so live startup events process first
    this.scheduleNext(3_000);
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.activeSweep) {
      await this.activeSweep;
    }
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.activeSweep = this.runSweep().finally(() => {
        this.activeSweep = null;
        if (this.running) {
          this.scheduleNext(this.intervalMs);
        }
      });
    }, delayMs);
    this.timer.unref();
  }

  public async recoverOnce(): Promise<number> {
    const canUpgradeFallbacks = this.hasApiKey && this.capacity.getCircuitState() !== 'OPEN';

    const candidates = await findDeliveriesNeedingCommentaryRecovery({
      limit: this.batchSize,
      includeFallback: canUpgradeFallbacks,
      prioritizeRecentFirst: true,
      matureAgeMs: 12_000,
    });

    if (candidates.length === 0) {
      return 0;
    }

    this.sweepCounter += 1;
    let enqueued = 0;

    for (const ball of candidates) {
      try {
        const isFallback = ball.commentaryStatus === 'FALLBACK';
        await this.queue.enqueueDelivery({
          ballId: ball.id,
          matchId: ball.matchId,
          seq: ball.seq,
          revision: 1000 + this.sweepCounter,
          priority: isFallback ? 10 : 5,
          allowFallbackUpgrade: isFallback,
        });
        enqueued += 1;
      } catch (err) {
        this.logger.warn(
          { ballId: ball.id, seq: ball.seq, err: err instanceof Error ? err.message : String(err) },
          'Failed to enqueue commentary recovery job',
        );
      }
    }

    return enqueued;
  }

  private async runSweep(): Promise<void> {
    if (!this.running || this.inFlight) return;
    this.inFlight = true;
    try {
      const enqueued = await this.recoverOnce();
      if (enqueued > 0) {
        this.logger.info({ enqueued }, 'Enqueued deliveries for commentary recovery');
      }
    } catch (err) {
      this.logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'Commentary recovery sweep failed',
      );
    } finally {
      this.inFlight = false;
    }
  }
}
