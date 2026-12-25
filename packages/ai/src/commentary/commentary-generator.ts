import { DEFAULT_GROQ_COMMENTARY_MODEL } from '@krikbuzz/shared';
import type { ZodType } from 'zod';
import { AiMetricsCollector } from '../ai-metrics.js';
import { AiServiceError } from '../ai-errors.js';
import { GroqStructuredClient } from '../groq-client.js';
import { CommentaryGenerationError } from './commentary.errors.js';
import { buildCommentaryUserPrompt, COMMENTARY_SYSTEM_PROMPT } from './commentary.prompt.js';
import { structuredCommentaryOutputSchema } from './commentary.schemas.js';
import { selectCommentaryStyle } from './commentary-style.js';
import type { CommentaryFacts, CommentaryGenerationSuccess } from './commentary.types.js';
import { validateAndRenderCommentary } from './commentary-validator.js';

export interface CommentaryCompletionClient {
  createStructuredJsonCompletionWithUsage<T>(params: {
    model: string;
    systemPrompt: string;
    userPrompt: string;
    schema: ZodType<T>;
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

export interface GroundedCommentaryGeneratorOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
  maxCharacters?: number;
  maxValidationRetries?: number;
  metrics?: AiMetricsCollector;
  clientFactory?: (apiKey: string, timeoutMs: number) => CommentaryCompletionClient;
}

export function mapAiServiceErrorToCommentaryError(err: unknown): CommentaryGenerationError {
  if (err instanceof CommentaryGenerationError) {
    return err;
  }
  if (err instanceof AiServiceError) {
    switch (err.code) {
      case 'MISSING_API_KEY':
        return new CommentaryGenerationError({
          code: 'MISSING_API_KEY',
          message: err.message,
          isRetryable: false,
        });
      case 'INVALID_API_KEY':
        return new CommentaryGenerationError({
          code: 'PROVIDER_AUTH_ERROR',
          message: err.message,
          isRetryable: false,
        });
      case 'MODEL_UNAVAILABLE':
      case 'UNSUPPORTED_STRUCTURED_OUTPUT':
        return new CommentaryGenerationError({
          code: 'MODEL_UNAVAILABLE',
          message: err.message,
          isRetryable: false,
        });
      case 'RATE_LIMITED':
        return new CommentaryGenerationError({
          code: 'PROVIDER_RATE_LIMIT',
          message: err.message,
          isRetryable: true,
          retryAfterMs: err.retryAfterMs,
        });
      case 'TIMEOUT':
        return new CommentaryGenerationError({
          code: 'PROVIDER_TIMEOUT',
          message: err.message,
          isRetryable: true,
        });
      case 'INVALID_RESPONSE':
        return new CommentaryGenerationError({
          code: 'INVALID_JSON',
          message: err.message,
          isRetryable: true,
        });
      default:
        return new CommentaryGenerationError({
          code: 'PROVIDER_UNAVAILABLE',
          message: err.message,
          isRetryable: err.isRetryable,
        });
    }
  }
  return new CommentaryGenerationError({
    code: 'PROVIDER_UNAVAILABLE',
    message: err instanceof Error ? err.message : 'Unknown provider error',
    isRetryable: true,
  });
}

export class GroundedCommentaryGenerator {
  private readonly apiKey: string | undefined;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxOutputTokens: number;
  private readonly maxCharacters: number;
  private readonly maxValidationRetries: number;
  private readonly metrics: AiMetricsCollector;
  private readonly clientFactory: NonNullable<GroundedCommentaryGeneratorOptions['clientFactory']>;

  constructor(options: GroundedCommentaryGeneratorOptions = {}) {
    this.apiKey = options.apiKey;
    this.model = options.model ?? DEFAULT_GROQ_COMMENTARY_MODEL;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.maxOutputTokens = options.maxOutputTokens ?? 80;
    this.maxCharacters = options.maxCharacters ?? 200;
    this.maxValidationRetries = options.maxValidationRetries ?? 1;
    this.metrics = options.metrics ?? new AiMetricsCollector();
    this.clientFactory =
      options.clientFactory ??
      ((apiKey, timeoutMs) =>
        new GroqStructuredClient({
          apiKey,
          defaultTimeoutMs: timeoutMs,
          metrics: this.metrics,
        }));
  }

  public getConfiguredModel(): string {
    return this.model;
  }

  public getAiMetricsSnapshot() {
    return this.metrics.getSnapshot();
  }

  public async generate(facts: CommentaryFacts): Promise<CommentaryGenerationSuccess> {
    if (!this.apiKey) {
      throw new CommentaryGenerationError({
        code: 'MISSING_API_KEY',
        message: 'GROQ_API_KEY is not configured for AI commentary',
        isRetryable: false,
      });
    }

    const style = selectCommentaryStyle(facts);
    const client = this.clientFactory(this.apiKey, this.timeoutMs);
    const userPrompt = buildCommentaryUserPrompt(facts, style);

    let lastError: CommentaryGenerationError | null = null;
    let totalIn = 0;
    let totalOut = 0;
    let totalLatency = 0;
    let validationRetries = 0;

    for (let attempt = 0; attempt <= this.maxValidationRetries; attempt += 1) {
      try {
        const promptForAttempt =
          attempt === 0
            ? userPrompt
            : JSON.stringify({
                ...JSON.parse(userPrompt),
                correctionNote: `Previous attempt failed grounding (${lastError?.code}). Strictly use only provided facts.`,
              });

        const completion = await client.createStructuredJsonCompletionWithUsage({
          model: this.model,
          systemPrompt: COMMENTARY_SYSTEM_PROMPT,
          userPrompt: promptForAttempt,
          schema: structuredCommentaryOutputSchema,
          timeoutMs: this.timeoutMs,
          maxTokens: this.maxOutputTokens,
          temperature: attempt === 0 ? 0.3 : 0,
        });

        totalIn += completion.inputTokens ?? 0;
        totalOut += completion.outputTokens ?? 0;
        totalLatency += completion.latencyMs;

        const rendered = validateAndRenderCommentary({
          rawOutput: completion.data,
          facts,
          maxCharacters: this.maxCharacters,
        });

        return {
          ok: true,
          commentary: rendered,
          source: 'ai',
          model: this.model,
          inputTokens: totalIn > 0 ? totalIn : null,
          outputTokens: totalOut > 0 ? totalOut : null,
          latencyMs: totalLatency,
          validationRetries,
        };
      } catch (err) {
        const mapped = mapAiServiceErrorToCommentaryError(err);
        lastError = mapped;

        const isCorrectableOutputError =
          mapped.code === 'FACTUAL_VALIDATION_FAILED' ||
          mapped.code === 'UNSUPPORTED_CLAIM' ||
          mapped.code === 'INVALID_JSON' ||
          mapped.code === 'INVALID_SCHEMA';

        if (!isCorrectableOutputError || attempt >= this.maxValidationRetries) {
          throw mapped;
        }
        validationRetries += 1;
      }
    }

    throw (
      lastError ??
      new CommentaryGenerationError({
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Commentary generation exhausted retries',
        isRetryable: false,
      })
    );
  }
}
