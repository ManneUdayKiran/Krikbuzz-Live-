export class PushMetricsService {
  private requestedCount = 0;
  private processedWickets = 0;
  private eligibleSubscriptions = 0;
  private pushAttempts = 0;
  private acceptedSends = 0;
  private failedSends = 0;
  private expiredSubscriptions = 0;
  private duplicateSuppressions = 0;
  private configurationErrors = 0;
  private latenciesMs: number[] = [];

  public recordRequested(): void {
    this.requestedCount += 1;
  }

  public recordWicketProcessed(latencyMs: number): void {
    this.processedWickets += 1;
    this.latenciesMs.push(Math.max(0, latencyMs));
    if (this.latenciesMs.length > 200) {
      this.latenciesMs.shift();
    }
  }

  public recordEligibleBatch(count: number): void {
    this.eligibleSubscriptions += count;
  }

  public recordAttempt(): void {
    this.pushAttempts += 1;
  }

  public recordAccepted(): void {
    this.acceptedSends += 1;
  }

  public recordFailed(): void {
    this.failedSends += 1;
  }

  public recordExpired(): void {
    this.expiredSubscriptions += 1;
  }

  public recordDuplicateSuppressed(): void {
    this.duplicateSuppressions += 1;
  }

  public recordConfigError(): void {
    this.configurationErrors += 1;
  }

  public getSnapshot() {
    const count = this.latenciesMs.length;
    const sorted = [...this.latenciesMs].sort((a, b) => a - b);
    const averageLatencyMs =
      count > 0 ? Math.round(sorted.reduce((sum, n) => sum + n, 0) / count) : 0;
    const p95LatencyMs =
      count > 0 ? Math.round(sorted[Math.min(count - 1, Math.floor(count * 0.95))]!) : 0;

    return {
      requestedCount: this.requestedCount,
      processedWickets: this.processedWickets,
      eligibleSubscriptions: this.eligibleSubscriptions,
      pushAttempts: this.pushAttempts,
      acceptedSends: this.acceptedSends,
      failedSends: this.failedSends,
      expiredSubscriptions: this.expiredSubscriptions,
      duplicateSuppressions: this.duplicateSuppressions,
      configurationErrors: this.configurationErrors,
      averageLatencyMs,
      p95LatencyMs,
    };
  }
}
