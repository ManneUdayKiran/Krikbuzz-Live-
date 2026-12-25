import { DEFAULT_GROQ_QA_MODEL, type AskStructuredIntent } from '@krikbuzz/shared';
import type { z } from 'zod';
import { AiServiceError } from '../ai-errors.js';
import { AiMetricsCollector } from '../ai-metrics.js';
import { GroqStructuredClient } from '../groq-client.js';
import { ConcurrencyGate, executeWithBoundedRetry, SimpleCircuitBreaker } from '../retry-policy.js';
import { structuredAskIntentSchema } from './ask-output.schema.js';
import {
  ASK_CLASSIFIER_SYSTEM_PROMPT,
  buildAskClassifierUserPrompt,
  type AskClassifierContextHint,
} from './ask.prompt.js';

export interface AskCompletionClient {
  createStructuredJsonCompletionWithUsage<T>(params: {
    model: string;
    systemPrompt: string;
    userPrompt: string;
    schema: z.ZodType<T>;
    timeoutMs: number;
    maxTokens?: number;
    temperature?: number;
  }): Promise<{
    data: T;
    inputTokens: number | null;
    outputTokens: number | null;
    latencyMs: number;
  }>;
}

export interface GroqAskClassifierOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
  maxConcurrency?: number;
  circuitFailureThreshold?: number;
  circuitCooldownMs?: number;
  client?: AskCompletionClient;
  metrics?: AiMetricsCollector;
}

export interface AskClassificationResult {
  intent: AskStructuredIntent;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
}

export class GroqAskClassifier {
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly client: AskCompletionClient | null;
  private readonly gate: ConcurrencyGate;
  private readonly circuit: SimpleCircuitBreaker;
  public readonly metrics: AiMetricsCollector;

  constructor(options: GroqAskClassifierOptions = {}) {
    this.model = options.model?.trim() || DEFAULT_GROQ_QA_MODEL;
    this.timeoutMs = options.timeoutMs ?? 6000;
    this.maxRetries = options.maxRetries ?? 1;
    this.metrics = options.metrics ?? new AiMetricsCollector();
    this.gate = new ConcurrencyGate(options.maxConcurrency ?? 8);
    this.circuit = new SimpleCircuitBreaker(
      options.circuitFailureThreshold ?? 5,
      options.circuitCooldownMs ?? 30_000,
    );

    if (options.client) {
      this.client = options.client;
    } else if (options.apiKey && options.apiKey.trim().length > 0) {
      this.client = new GroqStructuredClient({
        apiKey: options.apiKey.trim(),
        metrics: this.metrics,
        defaultTimeoutMs: this.timeoutMs,
      });
    } else {
      this.client = null;
    }
  }

  public isConfigured(): boolean {
    return this.client !== null;
  }

  public isCircuitOpen(): boolean {
    return this.circuit.isOpen();
  }

  public getModel(): string {
    return this.model;
  }

  public async classifyQuestion(params: {
    question: string;
    context?: AskClassifierContextHint | null;
  }): Promise<AskClassificationResult> {
    if (!this.client) {
      throw new AiServiceError({
        code: 'MISSING_API_KEY',
        message: 'GROQ_API_KEY is not configured for Ask the Match',
        isRetryable: false,
      });
    }

    if (this.circuit.isOpen()) {
      throw new AiServiceError({
        code: 'PROVIDER_ERROR',
        message: 'Ask AI provider circuit breaker is temporarily open',
        isRetryable: true,
      });
    }

    const userPrompt = buildAskClassifierUserPrompt({
      question: params.question,
      context: params.context,
    });

    const release = this.gate.tryAcquire();
    if (!release) {
      throw new AiServiceError({
        code: 'OVERLOADED',
        message: 'Ask AI concurrency gate is saturated',
        isRetryable: true,
      });
    }

    try {
      const result = await executeWithBoundedRetry(
        (remainingMs) =>
          this.client!.createStructuredJsonCompletionWithUsage({
            model: this.model,
            systemPrompt: ASK_CLASSIFIER_SYSTEM_PROMPT,
            userPrompt,
            schema: structuredAskIntentSchema,
            timeoutMs: Math.min(this.timeoutMs, remainingMs),
            maxTokens: 180,
            temperature: 0,
          }),
        {
          maxRetries: this.maxRetries,
          deadlineMs: this.timeoutMs,
          baseDelayMs: 200,
        },
      );
      this.circuit.recordSuccess();
      return {
        intent: result.data,
        model: this.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        latencyMs: result.latencyMs,
      };
    } catch (error) {
      const normalized =
        error instanceof AiServiceError
          ? error
          : new AiServiceError({
              code: 'PROVIDER_ERROR',
              message: 'Unexpected Ask AI classification failure',
              isRetryable: true,
            });
      if (normalized.code !== 'INVALID_RESPONSE') {
        this.circuit.recordProviderFailure();
      }
      throw normalized;
    } finally {
      release();
    }
  }
}
