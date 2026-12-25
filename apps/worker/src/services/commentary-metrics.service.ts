export class CommentaryMetricsService {
  private totalRequests = 0;
  private enqueuedJobs = 0;
  private succeededAiLines = 0;
  private fallbackLines = 0;
  private failedJobs = 0;
  private retryAttempts = 0;
  private validationFailures = 0;
  private providerTimeouts = 0;
  private rateLimitResponses = 0;
  private recoveryCount = 0;
  private totalInputTokens = 0;
  private totalOutputTokens = 0;
  private lastSuccessAt: string | null = null;
  private lastFailureAt: string | null = null;

  private readonly providerLatenciesMs: number[] = [];
  private readonly deliveryToCommentaryMs: number[] = [];
  private readonly maxSamples = 500;

  private pushSample(arr: number[], value: number): void {
    if (!Number.isFinite(value) || value < 0) return;
    arr.push(value);
    if (arr.length > this.maxSamples) arr.shift();
  }

  public recordEnqueued(): void {
    this.enqueuedJobs += 1;
  }

  public recordRequestAttempt(): void {
    this.totalRequests += 1;
  }

  public recordSuccess(params: {
    latencyMs: number;
    deliveryLagMs: number;
    inputTokens: number | null;
    outputTokens: number | null;
    isRecovery?: boolean;
  }): void {
    this.succeededAiLines += 1;
    this.lastSuccessAt = new Date().toISOString();
    this.pushSample(this.providerLatenciesMs, params.latencyMs);
    this.pushSample(this.deliveryToCommentaryMs, params.deliveryLagMs);
    if (params.inputTokens) this.totalInputTokens += params.inputTokens;
    if (params.outputTokens) this.totalOutputTokens += params.outputTokens;
    if (params.isRecovery) this.recoveryCount += 1;
  }

  public recordFallback(): void {
    this.fallbackLines += 1;
  }

  public recordRetry(): void {
    this.retryAttempts += 1;
  }

  public recordJobFailure(errorCode: string): void {
    this.failedJobs += 1;
    this.lastFailureAt = new Date().toISOString();
    if (
      errorCode === 'FACTUAL_VALIDATION_FAILED' ||
      errorCode === 'UNSUPPORTED_CLAIM' ||
      errorCode === 'INVALID_SCHEMA' ||
      errorCode === 'INVALID_JSON'
    ) {
      this.validationFailures += 1;
    } else if (errorCode === 'PROVIDER_TIMEOUT') {
      this.providerTimeouts += 1;
    } else if (errorCode === 'PROVIDER_RATE_LIMIT') {
      this.rateLimitResponses += 1;
    }
  }

  private percentile(sorted: number[], pct: number): number {
    if (sorted.length === 0) return 0;
    const idx = Math.min(
      sorted.length - 1,
      Math.max(0, Math.ceil((sorted.length * pct) / 100) - 1),
    );
    return Number((sorted[idx] ?? 0).toFixed(2));
  }

  private average(arr: number[]): number {
    if (arr.length === 0) return 0;
    return Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2));
  }

  public getSnapshot(circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN', queueDepth: number | null) {
    const sorted = [...this.providerLatenciesMs].sort((a, b) => a - b);
    return {
      totalRequests: this.totalRequests,
      enqueuedJobs: this.enqueuedJobs,
      succeededAiLines: this.succeededAiLines,
      fallbackLines: this.fallbackLines,
      failedJobs: this.failedJobs,
      retryAttempts: this.retryAttempts,
      validationFailures: this.validationFailures,
      providerTimeouts: this.providerTimeouts,
      rateLimitResponses: this.rateLimitResponses,
      recoveryCount: this.recoveryCount,
      circuitState,
      queueDepth,
      averageProviderLatencyMs: this.average(this.providerLatenciesMs),
      p50ProviderLatencyMs: this.percentile(sorted, 50),
      p95ProviderLatencyMs: this.percentile(sorted, 95),
      p99ProviderLatencyMs: this.percentile(sorted, 99),
      averageDeliveryToCommentaryMs: this.average(this.deliveryToCommentaryMs),
      totalInputTokens: this.totalInputTokens,
      totalOutputTokens: this.totalOutputTokens,
      lastSuccessAt: this.lastSuccessAt,
      lastFailureAt: this.lastFailureAt,
    };
  }
}
