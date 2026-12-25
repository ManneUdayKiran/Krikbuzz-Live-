import { DEFAULT_GROQ_SUMMARY_MODEL } from '@krikbuzz/shared';
import type { ZodType } from 'zod';
import { AiMetricsCollector } from '../ai-metrics.js';
import { GroqStructuredClient } from '../groq-client.js';
import { selectThreeHighlights } from './highlight-selector.js';
import { buildSummaryUserPrompt, SUMMARY_SYSTEM_PROMPT } from './summary.prompt.js';
import { structuredInningsSummarySchema } from './summary.schemas.js';
import type { InningsSummaryFacts, SummaryGenerationSuccess } from './summary.types.js';
import {
  mapAiErrorToSummaryError,
  SummaryGenerationError,
  validateAndRenderSummary,
} from './summary-validator.js';

export interface SummaryCompletionClient {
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

export interface GroundedSummaryGeneratorOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
  maxValidationRetries?: number;
  client?: SummaryCompletionClient;
  metrics?: AiMetricsCollector;
}

export class GroundedSummaryGenerator {
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxOutputTokens: number;
  private readonly maxValidationRetries: number;
  private readonly client: SummaryCompletionClient | null;
  public readonly metrics: AiMetricsCollector;

  constructor(options: GroundedSummaryGeneratorOptions = {}) {
    this.model = options.model?.trim() || DEFAULT_GROQ_SUMMARY_MODEL;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.maxOutputTokens = options.maxOutputTokens ?? 300;
    this.maxValidationRetries = options.maxValidationRetries ?? 1;
    this.metrics = options.metrics ?? new AiMetricsCollector();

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

  public getModel(): string {
    return this.model;
  }

  public async generate(facts: InningsSummaryFacts): Promise<SummaryGenerationSuccess> {
    if (!this.client) {
      throw new SummaryGenerationError({
        code: 'PROVIDER_UNAVAILABLE',
        message: 'GROQ_API_KEY is not configured for AI innings summary generation',
        isRetryable: false,
      });
    }

    const selectedCandidates = selectThreeHighlights(facts);
    let correctiveHint: string | undefined;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    const startMs = Date.now();

    for (let attempt = 0; attempt <= this.maxValidationRetries; attempt += 1) {
      try {
        const userPrompt = buildSummaryUserPrompt({
          facts,
          selectedCandidates,
          correctiveHint,
        });

        const completion = await this.client.createStructuredJsonCompletionWithUsage({
          model: this.model,
          systemPrompt: SUMMARY_SYSTEM_PROMPT,
          userPrompt,
          schema: structuredInningsSummarySchema,
          timeoutMs: this.timeoutMs,
          maxTokens: this.maxOutputTokens,
          temperature: 0.2,
        });

        if (completion.inputTokens) totalInputTokens += completion.inputTokens;
        if (completion.outputTokens) totalOutputTokens += completion.outputTokens;

        const validated = validateAndRenderSummary({
          rawOutput: completion.data,
          facts,
          selectedCandidates,
        });

        return {
          ok: true,
          summary: validated.summary,
          highlights: validated.highlights,
          candidateIds: validated.candidateIds,
          source: 'ai',
          model: this.model,
          inputTokens: totalInputTokens > 0 ? totalInputTokens : null,
          outputTokens: totalOutputTokens > 0 ? totalOutputTokens : null,
          latencyMs: Date.now() - startMs,
        };
      } catch (err) {
        const mapped = mapAiErrorToSummaryError(err);
        if (
          (mapped.code === 'FACTUAL_VALIDATION_FAILED' ||
            mapped.code === 'UNSUPPORTED_CLAIM' ||
            mapped.code === 'INVALID_SCHEMA') &&
          attempt < this.maxValidationRetries
        ) {
          correctiveHint = mapped.message;
          continue;
        }
        throw mapped;
      }
    }

    throw new SummaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Summary validation exhausted bounded retries',
      isRetryable: false,
    });
  }
}
