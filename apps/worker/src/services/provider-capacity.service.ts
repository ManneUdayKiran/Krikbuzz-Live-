export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface ProviderCapacityOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  requestsPerMinute?: number;
  dailyBudget?: number;
}

/**
 * Isolates AI commentary provider protection & optional request budgets cleanly
 * from chat moderation so commentary spikes/failures never break fan chat moderation.
 */
export class ProviderCapacityService {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly requestsPerMinute: number | undefined;
  private readonly dailyBudget: number | undefined;

  private consecutiveProviderFailures = 0;
  private openUntilMs = 0;
  private halfOpenProbeInFlight = false;
  private readonly minuteWindowMs: number[] = [];
  private dayBucketKey = '';
  private dayCount = 0;

  constructor(options: ProviderCapacityOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.cooldownMs = options.cooldownMs ?? 30_000;
    this.requestsPerMinute = options.requestsPerMinute;
    this.dailyBudget = options.dailyBudget;
  }

  public getCircuitState(nowMs = Date.now()): CircuitState {
    if (this.openUntilMs === 0) {
      return 'CLOSED';
    }
    if (nowMs >= this.openUntilMs) {
      return 'HALF_OPEN';
    }
    return 'OPEN';
  }

  public canRequest(nowMs = Date.now()): {
    allowed: boolean;
    reason?: 'CIRCUIT_OPEN' | 'BUDGET_EXHAUSTED';
    retryAtMs?: number;
  } {
    const state = this.getCircuitState(nowMs);
    if (state === 'OPEN') {
      return { allowed: false, reason: 'CIRCUIT_OPEN', retryAtMs: this.openUntilMs };
    }
    if (state === 'HALF_OPEN') {
      if (this.halfOpenProbeInFlight) {
        return { allowed: false, reason: 'CIRCUIT_OPEN', retryAtMs: nowMs + 2000 };
      }
      this.halfOpenProbeInFlight = true;
    }

    if (this.requestsPerMinute !== undefined) {
      const cutoff = nowMs - 60_000;
      while (this.minuteWindowMs.length > 0 && this.minuteWindowMs[0]! <= cutoff) {
        this.minuteWindowMs.shift();
      }
      if (this.minuteWindowMs.length >= this.requestsPerMinute) {
        const oldest = this.minuteWindowMs[0] ?? nowMs;
        return {
          allowed: false,
          reason: 'BUDGET_EXHAUSTED',
          retryAtMs: oldest + 60_000,
        };
      }
    }

    if (this.dailyBudget !== undefined) {
      const todayKey = new Date(nowMs).toISOString().slice(0, 10);
      if (this.dayBucketKey !== todayKey) {
        this.dayBucketKey = todayKey;
        this.dayCount = 0;
      }
      if (this.dayCount >= this.dailyBudget) {
        return {
          allowed: false,
          reason: 'BUDGET_EXHAUSTED',
          retryAtMs: nowMs + 3600_000,
        };
      }
    }

    return { allowed: true };
  }

  public recordRequestStarted(nowMs = Date.now()): void {
    if (this.requestsPerMinute !== undefined) {
      this.minuteWindowMs.push(nowMs);
    }
    if (this.dailyBudget !== undefined) {
      const todayKey = new Date(nowMs).toISOString().slice(0, 10);
      if (this.dayBucketKey !== todayKey) {
        this.dayBucketKey = todayKey;
        this.dayCount = 0;
      }
      this.dayCount += 1;
    }
  }

  public recordSuccess(): void {
    this.consecutiveProviderFailures = 0;
    this.openUntilMs = 0;
    this.halfOpenProbeInFlight = false;
  }

  public recordTransientProviderFailure(
    errorCode: string,
    nowMs = Date.now(),
    retryAfterMs?: number,
  ): void {
    this.halfOpenProbeInFlight = false;
    // Ordinary harmless validation rejections do not open the provider outage circuit
    if (
      errorCode === 'FACTUAL_VALIDATION_FAILED' ||
      errorCode === 'UNSUPPORTED_CLAIM' ||
      errorCode === 'INVALID_SCHEMA'
    ) {
      return;
    }

    this.consecutiveProviderFailures += 1;
    if (retryAfterMs && retryAfterMs > 0) {
      this.openUntilMs = Math.max(this.openUntilMs, nowMs + retryAfterMs);
      return;
    }
    if (this.consecutiveProviderFailures >= this.failureThreshold) {
      this.openUntilMs = nowMs + this.cooldownMs;
    }
  }
}
