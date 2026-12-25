export interface AiMetricsSnapshot {
  totalRequests: number;
  succeededRequests: number;
  failedRequests: number;
  timeouts: number;
  rateLimitedByProvider: number;
  invalidStructuredOutputs: number;
  retriesAttempted: number;
  circuitBreakerRejections: number;
  concurrencyRejections: number;
  averageLatencyMs: number;
  p95LatencyMs: number;
}

export class AiMetricsCollector {
  private totalRequests = 0;
  private succeededRequests = 0;
  private failedRequests = 0;
  private timeouts = 0;
  private rateLimitedByProvider = 0;
  private invalidStructuredOutputs = 0;
  private retriesAttempted = 0;
  private circuitBreakerRejections = 0;
  private concurrencyRejections = 0;
  private readonly latencySamplesMs: number[] = [];
  private readonly maxSamples = 200;

  public recordRequest(): void {
    this.totalRequests += 1;
  }

  public recordSuccess(latencyMs: number): void {
    this.succeededRequests += 1;
    this.pushLatency(latencyMs);
  }

  public recordFailure(
    reason: 'timeout' | 'rate_limit' | 'invalid_output' | 'other',
    latencyMs: number,
  ): void {
    this.failedRequests += 1;
    this.pushLatency(latencyMs);
    if (reason === 'timeout') {
      this.timeouts += 1;
    } else if (reason === 'rate_limit') {
      this.rateLimitedByProvider += 1;
    } else if (reason === 'invalid_output') {
      this.invalidStructuredOutputs += 1;
    }
  }

  public recordRetry(): void {
    this.retriesAttempted += 1;
  }

  public recordCircuitBreakerRejection(): void {
    this.circuitBreakerRejections += 1;
  }

  public recordConcurrencyRejection(): void {
    this.concurrencyRejections += 1;
  }

  private pushLatency(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) {
      return;
    }
    this.latencySamplesMs.push(ms);
    if (this.latencySamplesMs.length > this.maxSamples) {
      this.latencySamplesMs.shift();
    }
  }

  public getSnapshot(): AiMetricsSnapshot {
    const count = this.latencySamplesMs.length;
    if (count === 0) {
      return {
        totalRequests: this.totalRequests,
        succeededRequests: this.succeededRequests,
        failedRequests: this.failedRequests,
        timeouts: this.timeouts,
        rateLimitedByProvider: this.rateLimitedByProvider,
        invalidStructuredOutputs: this.invalidStructuredOutputs,
        retriesAttempted: this.retriesAttempted,
        circuitBreakerRejections: this.circuitBreakerRejections,
        concurrencyRejections: this.concurrencyRejections,
        averageLatencyMs: 0,
        p95LatencyMs: 0,
      };
    }

    let sum = 0;
    for (const v of this.latencySamplesMs) {
      sum += v;
    }
    const sorted = [...this.latencySamplesMs].sort((a, b) => a - b);
    const p95Idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1));

    return {
      totalRequests: this.totalRequests,
      succeededRequests: this.succeededRequests,
      failedRequests: this.failedRequests,
      timeouts: this.timeouts,
      rateLimitedByProvider: this.rateLimitedByProvider,
      invalidStructuredOutputs: this.invalidStructuredOutputs,
      retriesAttempted: this.retriesAttempted,
      circuitBreakerRejections: this.circuitBreakerRejections,
      concurrencyRejections: this.concurrencyRejections,
      averageLatencyMs: Number((sum / count).toFixed(2)),
      p95LatencyMs: Number((sorted[p95Idx] ?? 0).toFixed(2)),
    };
  }
}
