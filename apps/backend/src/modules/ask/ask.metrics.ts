import type { AskAdminMetricsResponse } from '@krikbuzz/shared';

const MAX_LATENCY_SAMPLES = 500;

export class AskMetricsCollector {
  private totalQuestions = 0;
  private supportedQuestions = 0;
  private unsupportedQuestions = 0;
  private clarificationRequests = 0;
  private llmClassifiedQuestions = 0;
  private deterministicFallbackQuestions = 0;
  private intentCacheHits = 0;
  private answerCacheHits = 0;
  private classificationErrors = 0;
  private invalidStructuredOutputs = 0;
  private entityResolutionFailures = 0;
  private databaseToolFailures = 0;
  private numericalValidationFailures = 0;
  private providerTimeouts = 0;
  private rateLimitedRequests = 0;
  private successfulVerifiedAnswers = 0;
  private totalInputTokens = 0;
  private totalOutputTokens = 0;
  private latencySamples: number[] = [];

  public recordQuestionStart(): void {
    this.totalQuestions += 1;
  }

  public recordLlmClassified(tokens: {
    inputTokens: number | null;
    outputTokens: number | null;
    latencyMs: number;
  }): void {
    this.llmClassifiedQuestions += 1;
    if (tokens.inputTokens && tokens.inputTokens > 0) {
      this.totalInputTokens += tokens.inputTokens;
    }
    if (tokens.outputTokens && tokens.outputTokens > 0) {
      this.totalOutputTokens += tokens.outputTokens;
    }
  }

  public recordDeterministicFallback(): void {
    this.deterministicFallbackQuestions += 1;
  }

  public recordIntentCacheHit(): void {
    this.intentCacheHits += 1;
  }

  public recordAnswerCacheHit(): void {
    this.answerCacheHits += 1;
  }

  public recordClassificationError(code: string): void {
    this.classificationErrors += 1;
    if (code === 'INVALID_RESPONSE' || code === 'INVALID_SCHEMA') {
      this.invalidStructuredOutputs += 1;
    }
  }

  public recordProviderTimeout(): void {
    this.providerTimeouts += 1;
  }

  public recordRateLimited(): void {
    this.rateLimitedRequests += 1;
  }

  public recordEntityResolutionFailure(): void {
    this.entityResolutionFailures += 1;
  }

  public recordDatabaseToolFailure(): void {
    this.databaseToolFailures += 1;
  }

  public recordNumericalValidationFailure(): void {
    this.numericalValidationFailures += 1;
  }

  public recordOutcome(outcome: {
    kind: 'supported' | 'unsupported' | 'clarification';
    verified: boolean;
    latencyMs: number;
  }): void {
    if (outcome.kind === 'supported') {
      this.supportedQuestions += 1;
    } else if (outcome.kind === 'unsupported') {
      this.unsupportedQuestions += 1;
    } else {
      this.clarificationRequests += 1;
    }
    if (outcome.verified) {
      this.successfulVerifiedAnswers += 1;
    }
    this.latencySamples.push(outcome.latencyMs);
    if (this.latencySamples.length > MAX_LATENCY_SAMPLES) {
      this.latencySamples.shift();
    }
  }

  public getSnapshot(): AskAdminMetricsResponse {
    const count = this.latencySamples.length;
    const sorted = [...this.latencySamples].sort((a, b) => a - b);
    const avg = count > 0 ? Math.round(sorted.reduce((sum, v) => sum + v, 0) / count) : 0;
    const p95Idx = count > 0 ? Math.min(count - 1, Math.floor(count * 0.95)) : 0;
    const p95 = count > 0 ? Math.round(sorted[p95Idx]!) : 0;

    return {
      totalQuestions: this.totalQuestions,
      supportedQuestions: this.supportedQuestions,
      unsupportedQuestions: this.unsupportedQuestions,
      clarificationRequests: this.clarificationRequests,
      llmClassifiedQuestions: this.llmClassifiedQuestions,
      deterministicFallbackQuestions: this.deterministicFallbackQuestions,
      intentCacheHits: this.intentCacheHits,
      answerCacheHits: this.answerCacheHits,
      classificationErrors: this.classificationErrors,
      invalidStructuredOutputs: this.invalidStructuredOutputs,
      entityResolutionFailures: this.entityResolutionFailures,
      databaseToolFailures: this.databaseToolFailures,
      numericalValidationFailures: this.numericalValidationFailures,
      providerTimeouts: this.providerTimeouts,
      rateLimitedRequests: this.rateLimitedRequests,
      successfulVerifiedAnswers: this.successfulVerifiedAnswers,
      averageLatencyMs: avg,
      p95LatencyMs: p95,
      totalInputTokens: this.totalInputTokens,
      totalOutputTokens: this.totalOutputTokens,
    };
  }
}

export const askMetrics = new AskMetricsCollector();
