import {
  ASK_CLASSIFIER_PROMPT_VERSION,
  type AskClassifierContextHint,
  type GroqAskClassifier,
} from '@krikbuzz/ai';
import { logger } from '../../../config/logger.js';
import { AskProviderUnavailableError } from '../ask.errors.js';
import type { ClassifiedIntentResult, NormalizedQuestion } from '../ask.types.js';
import type { AskCacheService } from '../cache/ask-cache.js';
import { classifyWithDeterministicFallback, detectPreCheckGuard } from './intent-fallback.js';

export interface AskMetricsRecorder {
  recordLlmClassified(tokens: {
    inputTokens: number | null;
    outputTokens: number | null;
    latencyMs: number;
  }): void;
  recordDeterministicFallback(): void;
  recordIntentCacheHit(): void;
  recordClassificationError(code: string): void;
  recordProviderTimeout(): void;
}

export class AskIntentClassifierService {
  private readonly classifier: GroqAskClassifier;
  private readonly cache: AskCacheService;
  private readonly metrics: AskMetricsRecorder;
  private readonly inflight = new Map<string, Promise<ClassifiedIntentResult>>();

  constructor(params: {
    classifier: GroqAskClassifier;
    cache: AskCacheService;
    metrics: AskMetricsRecorder;
  }) {
    this.classifier = params.classifier;
    this.cache = params.cache;
    this.metrics = params.metrics;
  }

  public async classify(params: {
    normalized: NormalizedQuestion;
    context?: AskClassifierContextHint | null;
  }): Promise<ClassifiedIntentResult> {
    const { normalized, context } = params;

    // 1. Pre-check security / prompt injection & obvious unsupported external topics
    const guard = detectPreCheckGuard(normalized);
    if (guard) {
      return {
        structuredIntent: guard.intent,
        source: 'guard',
        model: 'security-guard',
        inputTokens: null,
        outputTokens: null,
        latencyMs: 0,
        guardReason: guard.reason,
      };
    }

    // 2. Skip shared intent cache for context-dependent follow-up pronouns so personal sessions never mix
    const isCacheEligible = !normalized.hasPronounReference && !context?.lastPlayerName;
    const contextSignature = context
      ? `${context.lastPlayerName ?? ''}|${context.lastTeamName ?? ''}|${context.lastInnings ?? ''}`
      : 'none';
    const intentCacheKey = this.cache.buildIntentCacheKey({
      promptVersion: ASK_CLASSIFIER_PROMPT_VERSION,
      model: this.classifier.getModel(),
      contextSignature,
      questionKey: normalized.cacheKeyText,
    });

    if (isCacheEligible) {
      const cachedIntent = await this.cache.getCachedIntent(intentCacheKey);
      if (cachedIntent) {
        this.metrics.recordIntentCacheHit();
        return {
          structuredIntent: cachedIntent,
          source: 'intent_cache',
          model: this.classifier.getModel(),
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: 0,
        };
      }
    }

    // 3. Single-flight coalescing for identical concurrent public classifications
    if (isCacheEligible) {
      const existing = this.inflight.get(intentCacheKey);
      if (existing) {
        return existing;
      }
    }

    const work = this.executeClassification(
      normalized,
      context,
      isCacheEligible ? intentCacheKey : null,
    );
    if (isCacheEligible) {
      this.inflight.set(intentCacheKey, work);
    }

    try {
      return await work;
    } finally {
      if (isCacheEligible) {
        this.inflight.delete(intentCacheKey);
      }
    }
  }

  private async executeClassification(
    normalized: NormalizedQuestion,
    context: AskClassifierContextHint | null | undefined,
    cacheKey: string | null,
  ): Promise<ClassifiedIntentResult> {
    if (this.classifier.isConfigured() && !this.classifier.isCircuitOpen()) {
      try {
        const aiResult = await this.classifier.classifyQuestion({
          question: normalized.trimmed,
          context,
        });
        this.metrics.recordLlmClassified({
          inputTokens: aiResult.inputTokens,
          outputTokens: aiResult.outputTokens,
          latencyMs: aiResult.latencyMs,
        });
        if (cacheKey) {
          await this.cache.setCachedIntent(cacheKey, aiResult.intent);
        }
        return {
          structuredIntent: aiResult.intent,
          source: 'groq',
          model: aiResult.model,
          inputTokens: aiResult.inputTokens,
          outputTokens: aiResult.outputTokens,
          latencyMs: aiResult.latencyMs,
        };
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code ?? 'PROVIDER_ERROR')
            : 'PROVIDER_ERROR';
        this.metrics.recordClassificationError(code);
        if (code === 'TIMEOUT') {
          this.metrics.recordProviderTimeout();
        }
        logger.warn({ code }, 'Ask Groq classification failed; attempting bounded fallback');
      }
    }

    const fallbackIntent = classifyWithDeterministicFallback(normalized, context);
    if (fallbackIntent) {
      this.metrics.recordDeterministicFallback();
      return {
        structuredIntent: fallbackIntent,
        source: 'fallback',
        model: 'deterministic-fallback',
        inputTokens: null,
        outputTokens: null,
        latencyMs: 0,
      };
    }

    throw new AskProviderUnavailableError();
  }
}
