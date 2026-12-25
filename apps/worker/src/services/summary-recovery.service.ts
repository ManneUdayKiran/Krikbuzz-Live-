import { findCompletedInningsNeedingSummaryRecovery } from '@krikbuzz/database';
import type pino from 'pino';
import type { SummaryEnqueueTarget } from '../processors/summary-outbox.processor.js';
import type { ProviderCapacityService } from './provider-capacity.service.js';
import type { SummaryMetricsService } from './summary-metrics.service.js';

export class SummaryRecoveryService {
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private readonly queue: SummaryEnqueueTarget;
  private readonly capacity: ProviderCapacityService;
  private readonly metrics: SummaryMetricsService;
  private readonly logger: pino.Logger;

  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private activeSweep: Promise<void> | null = null;

  constructor(options: {
    intervalMs?: number;
    batchSize?: number;
    queue: SummaryEnqueueTarget;
    capacity: ProviderCapacityService;
    metrics: SummaryMetricsService;
    logger: pino.Logger;
  }) {
    this.intervalMs = options.intervalMs ?? 60_000;
    this.batchSize = options.batchSize ?? 5;
    this.queue = options.queue;
    this.capacity = options.capacity;
    this.metrics = options.metrics;
    this.logger = options.logger;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.scheduleNext(10_000);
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
      this.activeSweep = this.runSweep()
        .then(() => undefined)
        .finally(() => {
          this.activeSweep = null;
          if (this.running) this.scheduleNext(this.intervalMs);
        });
    }, delayMs);
    this.timer.unref();
  }

  public async runSweep(): Promise<number> {
    try {
      const canUpgradeFallback = this.capacity.canRequest().allowed;
      const items = await findCompletedInningsNeedingSummaryRecovery({
        limit: this.batchSize,
        includeFallback: canUpgradeFallback,
      });
      for (const item of items) {
        await this.queue.enqueueInningsSummary({
          inningsId: item.inningsId,
          matchId: item.matchId,
          cycle: item.cycleNumber,
          innings: item.inningsNumber,
          allowUpgradeFallback: item.currentStatus === 'FALLBACK',
        });
      }
      this.metrics.recordRecoveryRun(items.length);
      return items.length;
    } catch (err) {
      this.logger.warn({ err }, 'Summary recovery sweep failed');
      return 0;
    }
  }
}
