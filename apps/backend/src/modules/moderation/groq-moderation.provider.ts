import {
  AiMetricsCollector,
  AiServiceError,
  ConcurrencyGate,
  executeWithBoundedRetry,
  GroqStructuredClient,
  SimpleCircuitBreaker,
} from '@krikbuzz/ai';
import { type z } from 'zod';
import { getEnv } from '../../config/env.js';
import { buildModerationUserPayload, MODERATION_SYSTEM_PROMPT } from './moderation.prompt.js';
import {
  structuredModerationDecisionSchema,
  type ModerationProvider,
  type ModerationProviderInput,
  type ValidatedModerationDecision,
} from './moderation.types.js';

export interface GroqModerationProviderOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
  maxConcurrency?: number;
  aiMetrics?: AiMetricsCollector;
  clientFactory?: (
    apiKey: string,
    timeoutMs: number,
  ) => {
    createStructuredJsonCompletion<T>(params: {
      model: string;
      systemPrompt: string;
      userPrompt: string;
      schema: z.ZodType<T>;
      timeoutMs: number;
      maxTokens?: number;
      temperature?: number;
    }): Promise<T>;
  };
}

export class GroqModerationProvider implements ModerationProvider {
  private readonly explicitApiKey: string | undefined;
  private readonly explicitModel: string | undefined;
  private readonly explicitTimeoutMs: number | undefined;
  private readonly explicitMaxRetries: number | undefined;
  private readonly aiMetrics: AiMetricsCollector;
  private readonly gate: ConcurrencyGate;
  private readonly circuitBreaker: SimpleCircuitBreaker;
  private readonly clientFactory: NonNullable<GroqModerationProviderOptions['clientFactory']>;

  constructor(options: GroqModerationProviderOptions = {}) {
    this.explicitApiKey = options.apiKey;
    this.explicitModel = options.model;
    this.explicitTimeoutMs = options.timeoutMs;
    this.explicitMaxRetries = options.maxRetries;
    this.aiMetrics = options.aiMetrics ?? new AiMetricsCollector();
    this.gate = new ConcurrencyGate(options.maxConcurrency ?? getEnv().MODERATION_MAX_CONCURRENCY);
    this.circuitBreaker = new SimpleCircuitBreaker(5, 15_000);
    this.clientFactory =
      options.clientFactory ??
      ((apiKey, timeoutMs) =>
        new GroqStructuredClient({
          apiKey,
          defaultTimeoutMs: timeoutMs,
          metrics: this.aiMetrics,
        }));
  }

  public getAiMetrics() {
    return this.aiMetrics.getSnapshot();
  }

  public async classify(input: ModerationProviderInput): Promise<ValidatedModerationDecision> {
    const env = getEnv();
    const apiKey = this.explicitApiKey ?? env.GROQ_API_KEY;
    if (!apiKey) {
      throw new AiServiceError({
        code: 'MISSING_API_KEY',
        message: 'AI moderation service is not configured',
        isRetryable: false,
      });
    }

    if (this.circuitBreaker.isOpen()) {
      this.aiMetrics.recordCircuitBreakerRejection();
      throw new AiServiceError({
        code: 'CIRCUIT_OPEN',
        message: 'Moderation service is temporarily recovering',
        isRetryable: false,
      });
    }

    const release = this.gate.tryAcquire();
    if (!release) {
      this.aiMetrics.recordConcurrencyRejection();
      throw new AiServiceError({
        code: 'OVERLOADED',
        message: 'Moderation capacity temporarily busy',
        isRetryable: false,
      });
    }

    const model = this.explicitModel ?? env.GROQ_MODERATION_MODEL;
    const timeoutMs = this.explicitTimeoutMs ?? env.MODERATION_TIMEOUT_MS;
    const maxRetries = this.explicitMaxRetries ?? env.MODERATION_MAX_RETRIES;
    const client = this.clientFactory(apiKey, timeoutMs);

    try {
      const decision = await executeWithBoundedRetry(
        async (remainingMs) =>
          client.createStructuredJsonCompletion({
            model,
            systemPrompt: MODERATION_SYSTEM_PROMPT,
            userPrompt: buildModerationUserPayload(input),
            schema: structuredModerationDecisionSchema,
            timeoutMs: Math.min(timeoutMs, remainingMs),
            maxTokens: 96,
            temperature: 0,
          }),
        {
          maxRetries,
          deadlineMs: timeoutMs + maxRetries * 700,
          onRetry: () => {
            this.aiMetrics.recordRetry();
          },
        },
      );

      this.circuitBreaker.recordSuccess();
      return decision;
    } catch (error) {
      if (
        error instanceof AiServiceError &&
        ['TIMEOUT', 'RATE_LIMITED', 'PROVIDER_ERROR', 'NETWORK_ERROR'].includes(error.code)
      ) {
        this.circuitBreaker.recordProviderFailure();
      }
      throw error;
    } finally {
      release();
    }
  }
}
