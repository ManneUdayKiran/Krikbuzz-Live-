export class SummaryMetricsService {
  private requestedCount = 0;
  private succeededAiCount = 0;
  private fallbackCount = 0;
  private validationFailures = 0;
  private duplicateSuppressions = 0;
  private recoveryRuns = 0;
  private backfillCount = 0;
  private totalInputTokens = 0;
  private totalOutputTokens = 0;
  private latencySamples: number[] = [];

  public recordRequested(): void {
    this.requestedCount += 1;
  }

  public recordAiSuccess(tokens: {
    inputTokens: number | null;
    outputTokens: number | null;
    latencyMs: number;
  }): void {
    this.succeededAiCount += 1;
    if (tokens.inputTokens) this.totalInputTokens += tokens.inputTokens;
    if (tokens.outputTokens) this.totalOutputTokens += tokens.outputTokens;
    this.latencySamples.push(tokens.latencyMs);
    if (this.latencySamples.length > 200) this.latencySamples.shift();
  }

  public recordFallback(): void {
    this.fallbackCount += 1;
  }

  public recordValidationFailure(): void {
    this.validationFailures += 1;
  }

  public recordDuplicateSuppression(): void {
    this.duplicateSuppressions += 1;
  }

  public recordRecoveryRun(requeuedCount: number): void {
    this.recoveryRuns += 1;
    this.backfillCount += requeuedCount;
  }

  public getRuntimeSnapshot() {
    const count = this.latencySamples.length;
    const sorted = [...this.latencySamples].sort((a, b) => a - b);
    const avg = count > 0 ? Math.round(sorted.reduce((s, v) => s + v, 0) / count) : 0;
    const p95 = count > 0 ? Math.round(sorted[Math.min(count - 1, Math.floor(count * 0.95))]!) : 0;

    return {
      requestedCount: this.requestedCount,
      succeededAiCount: this.succeededAiCount,
      fallbackCount: this.fallbackCount,
      validationFailures: this.validationFailures,
      duplicateSuppressions: this.duplicateSuppressions,
      recoveryRuns: this.recoveryRuns,
      backfillCount: this.backfillCount,
      averageLatencyMs: avg,
      p95LatencyMs: p95,
      totalInputTokens: this.totalInputTokens,
      totalOutputTokens: this.totalOutputTokens,
    };
  }
}
