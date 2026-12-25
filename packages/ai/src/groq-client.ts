import Groq from 'groq-sdk';
import type { z } from 'zod';
import { AiServiceError } from './ai-errors.js';
import type { AiMetricsCollector } from './ai-metrics.js';

export interface StructuredCompletionParams<T> {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
  maxTokens?: number;
  temperature?: number;
}

export interface GroqClientWrapperOptions {
  apiKey: string;
  metrics?: AiMetricsCollector;
  defaultTimeoutMs?: number;
}

const cachedClients = new Map<string, Groq>();

function getOrCreateSdkClient(apiKey: string, timeoutMs: number): Groq {
  const key = `${apiKey}:${timeoutMs}`;
  let instance = cachedClients.get(key);
  if (!instance) {
    // Disable SDK automatic retries so caller bounded retry policy owns the total attempt count.
    instance = new Groq({
      apiKey,
      timeout: timeoutMs,
      maxRetries: 0,
    });
    cachedClients.set(key, instance);
  }
  return instance;
}

export function normalizeGroqSdkError(error: unknown): AiServiceError {
  if (error instanceof AiServiceError) {
    return error;
  }

  if (
    error instanceof Groq.APIConnectionTimeoutError ||
    (error instanceof Error && error.name === 'AbortError')
  ) {
    return new AiServiceError({
      code: 'TIMEOUT',
      message: 'Moderation request timed out',
      isRetryable: true,
    });
  }

  if (error instanceof Groq.APIError) {
    const status = typeof error.status === 'number' ? error.status : 500;
    if (status === 401 || status === 403) {
      return new AiServiceError({
        code: 'INVALID_API_KEY',
        message: 'AI provider authentication failed',
        isRetryable: false,
      });
    }
    if (status === 404) {
      return new AiServiceError({
        code: 'MODEL_UNAVAILABLE',
        message: 'Configured AI model is unavailable',
        isRetryable: false,
      });
    }
    if (status === 400 || status === 422) {
      const lower = (error.message ?? '').toLowerCase();
      if (lower.includes('response_format') || lower.includes('json')) {
        return new AiServiceError({
          code: 'UNSUPPORTED_STRUCTURED_OUTPUT',
          message: 'Configured AI model does not support JSON output format',
          isRetryable: false,
        });
      }
      return new AiServiceError({
        code: 'MODEL_UNAVAILABLE',
        message: 'Configured AI model rejected request parameters',
        isRetryable: false,
      });
    }
    if (status === 429) {
      const retryHeader = error.headers?.['retry-after'];
      let retryAfterMs: number | undefined;
      if (typeof retryHeader === 'string' && /^\d+(\.\d+)?$/.test(retryHeader.trim())) {
        retryAfterMs = Math.max(250, Math.round(Number(retryHeader.trim()) * 1000));
      }
      return new AiServiceError({
        code: 'RATE_LIMITED',
        message: 'AI provider rate limit exceeded',
        isRetryable: true,
        retryAfterMs,
      });
    }
    if (status >= 500) {
      return new AiServiceError({
        code: 'PROVIDER_ERROR',
        message: 'AI provider temporary server error',
        isRetryable: true,
      });
    }
  }

  return new AiServiceError({
    code: 'NETWORK_ERROR',
    message: 'Unable to reach AI moderation provider',
    isRetryable: true,
  });
}

export class GroqStructuredClient {
  private readonly apiKey: string;
  private readonly metrics: AiMetricsCollector | undefined;
  private readonly defaultTimeoutMs: number;

  constructor(options: GroqClientWrapperOptions) {
    this.apiKey = options.apiKey;
    this.metrics = options.metrics;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 4000;
  }

  public async createStructuredJsonCompletion<T>(
    params: StructuredCompletionParams<T>,
  ): Promise<T> {
    const detailed = await this.createStructuredJsonCompletionWithUsage(params);
    return detailed.data;
  }

  public async createStructuredJsonCompletionWithUsage<T>(
    params: StructuredCompletionParams<T>,
  ): Promise<{
    data: T;
    inputTokens: number | null;
    outputTokens: number | null;
    latencyMs: number;
  }> {
    const startMs = Date.now();
    this.metrics?.recordRequest();

    const timeoutMs = Math.max(200, params.timeoutMs || this.defaultTimeoutMs);
    const sdk = getOrCreateSdkClient(this.apiKey, timeoutMs);

    try {
      const completion = await sdk.chat.completions.create(
        {
          model: params.model,
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: params.userPrompt },
          ],
          response_format: { type: 'json_object' },
          temperature: params.temperature ?? 0,
          max_tokens: params.maxTokens ?? 120,
        },
        {
          timeout: timeoutMs,
          maxRetries: 0,
        },
      );

      const content = completion.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || content.trim().length === 0) {
        const err = new AiServiceError({
          code: 'INVALID_RESPONSE',
          message: 'Empty response from AI provider',
          isRetryable: true,
        });
        this.metrics?.recordFailure('invalid_output', Date.now() - startMs);
        throw err;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(content);
      } catch {
        const err = new AiServiceError({
          code: 'INVALID_RESPONSE',
          message: 'Malformed JSON returned by AI provider',
          isRetryable: true,
        });
        this.metrics?.recordFailure('invalid_output', Date.now() - startMs);
        throw err;
      }

      const validated = params.schema.safeParse(parsedJson);
      if (!validated.success) {
        const err = new AiServiceError({
          code: 'INVALID_RESPONSE',
          message: 'Structured AI response failed schema validation',
          isRetryable: true,
        });
        this.metrics?.recordFailure('invalid_output', Date.now() - startMs);
        throw err;
      }

      const latencyMs = Date.now() - startMs;
      this.metrics?.recordSuccess(latencyMs);
      return {
        data: validated.data,
        inputTokens: completion.usage?.prompt_tokens ?? null,
        outputTokens: completion.usage?.completion_tokens ?? null,
        latencyMs,
      };
    } catch (error) {
      const normalized = normalizeGroqSdkError(error);
      if (!(error instanceof AiServiceError && error.code === 'INVALID_RESPONSE')) {
        const reason =
          normalized.code === 'TIMEOUT'
            ? 'timeout'
            : normalized.code === 'RATE_LIMITED'
              ? 'rate_limit'
              : 'other';
        this.metrics?.recordFailure(reason, Date.now() - startMs);
      }
      throw normalized;
    }
  }
}
