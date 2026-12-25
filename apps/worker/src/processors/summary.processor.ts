import { randomUUID } from 'node:crypto';
import {
  buildDeterministicSummary,
  buildInningsSummaryFacts,
  mapAiErrorToSummaryError,
  type CompletedInningsSummarySource,
  type InningsSummaryFacts,
  type SummaryGenerationSuccess,
} from '@krikbuzz/ai';
import {
  acquireInningsSummaryClaim,
  loadCompletedInningsForSummary,
  persistAiInningsSummaryTransactional,
  persistFallbackInningsSummaryTransactional,
  releaseSummaryClaimOnFailure,
} from '@krikbuzz/database';
import { DEFAULT_SUMMARY_QUEUE_NAME } from '@krikbuzz/shared';
import { Worker, type ConnectionOptions, type Job } from 'bullmq';
import type pino from 'pino';
import { createBullMqRedisConnection } from '../queues/commentary.queue.js';
import type { SummaryJobData } from '../queues/summary.queue.js';
import type { ProviderCapacityService } from '../services/provider-capacity.service.js';
import type { SummaryMetricsService } from '../services/summary-metrics.service.js';

export interface SummaryGeneratorInterface {
  isConfigured(): boolean;
  getModel(): string;
  generate(facts: InningsSummaryFacts): Promise<SummaryGenerationSuccess>;
}

export interface SummaryJobRepository {
  loadCompletedInnings(inningsId: string): Promise<CompletedInningsSummarySource | null>;
  acquireClaim(params: {
    inningsId: string;
    claimToken: string;
    leaseMs: number;
    allowUpgradeFallback?: boolean;
  }): Promise<'ACQUIRED' | 'ALREADY_COMPLETED' | 'ALREADY_CLAIMED'>;
  persistAiSummary(params: {
    inningsId: string;
    claimToken: string;
    matchId: string;
    cycleNumber: number;
    inningsNumber: number;
    teamName: string;
    runs: number;
    wickets: number;
    overs: string;
    summary: string;
    highlights: [string, string, string];
    sourceSeq: number | null;
    sourceFacts: Record<string, unknown>;
    modelName: string;
    inputTokens: number | null;
    outputTokens: number | null;
    latencyMs: number;
  }): Promise<{ persisted: boolean; version: number }>;
  persistFallbackSummary(params: {
    inningsId: string;
    claimToken: string;
    matchId: string;
    cycleNumber: number;
    inningsNumber: number;
    teamName: string;
    runs: number;
    wickets: number;
    overs: string;
    summary: string;
    highlights: [string, string, string];
    sourceSeq: number | null;
    sourceFacts: Record<string, unknown>;
    errorCode: string;
    nextRetryAt: Date | null;
  }): Promise<{ persisted: boolean; version: number }>;
  releaseFailureClaim(params: {
    inningsId: string;
    claimToken: string;
    errorCode: string;
    nextRetryAt: Date;
  }): Promise<boolean>;
}

const defaultRepo: SummaryJobRepository = {
  loadCompletedInnings: (id) => loadCompletedInningsForSummary(id),
  acquireClaim: (p) => acquireInningsSummaryClaim(p),
  persistAiSummary: (p) => persistAiInningsSummaryTransactional(p),
  persistFallbackSummary: (p) => persistFallbackInningsSummaryTransactional(p),
  releaseFailureClaim: (p) => releaseSummaryClaimOnFailure(p),
};

export class SummaryJobProcessor {
  private readonly generator: SummaryGeneratorInterface;
  private readonly capacity: ProviderCapacityService;
  private readonly repo: SummaryJobRepository;
  private readonly metrics: SummaryMetricsService;
  private readonly logger: pino.Logger;
  private readonly leaseMs: number;

  constructor(options: {
    generator: SummaryGeneratorInterface;
    capacity: ProviderCapacityService;
    repo?: SummaryJobRepository;
    metrics: SummaryMetricsService;
    logger: pino.Logger;
    leaseMs?: number;
  }) {
    this.generator = options.generator;
    this.capacity = options.capacity;
    this.repo = options.repo ?? defaultRepo;
    this.metrics = options.metrics;
    this.logger = options.logger;
    this.leaseMs = options.leaseMs ?? 25_000;
  }

  public async processJob(params: {
    data: SummaryJobData;
    attemptsMade: number;
    maxAttempts: number;
  }): Promise<'ai' | 'fallback' | 'skipped'> {
    const { inningsId, allowUpgradeFallback } = params.data;
    const completed = await this.repo.loadCompletedInnings(inningsId);
    if (!completed) {
      this.metrics.recordDuplicateSuppression();
      return 'skipped';
    }

    const claimToken = `sum:${randomUUID()}`;
    const claimResult = await this.repo.acquireClaim({
      inningsId,
      claimToken,
      leaseMs: this.leaseMs,
      allowUpgradeFallback,
    });

    if (claimResult === 'ALREADY_COMPLETED' || claimResult === 'ALREADY_CLAIMED') {
      this.metrics.recordDuplicateSuppression();
      return 'skipped';
    }

    const facts = buildInningsSummaryFacts(completed);
    const sourceFactsRecord = facts as unknown as Record<string, unknown>;

    const isFinalAttempt = params.attemptsMade + 1 >= params.maxAttempts;
    const permit = this.capacity.canRequest();

    if (!this.generator.isConfigured() || !permit.allowed) {
      return this.persistFallback({
        inningsId,
        claimToken,
        facts,
        sourceFactsRecord,
        errorCode: this.generator.isConfigured()
          ? (permit.reason ?? 'CIRCUIT_OPEN')
          : 'MISSING_API_KEY',
      });
    }

    try {
      this.capacity.recordRequestStarted();
      const generated = await this.generator.generate(facts);
      this.capacity.recordSuccess();

      await this.repo.persistAiSummary({
        inningsId,
        claimToken,
        matchId: facts.matchId,
        cycleNumber: facts.cycleNumber,
        inningsNumber: facts.inningsNumber,
        teamName: facts.battingTeamName,
        runs: facts.runs,
        wickets: facts.wickets,
        overs: facts.overs,
        summary: generated.summary,
        highlights: generated.highlights,
        sourceSeq: facts.sourceSeq,
        sourceFacts: sourceFactsRecord,
        modelName: generated.model,
        inputTokens: generated.inputTokens,
        outputTokens: generated.outputTokens,
        latencyMs: generated.latencyMs,
      });

      this.metrics.recordAiSuccess({
        inputTokens: generated.inputTokens,
        outputTokens: generated.outputTokens,
        latencyMs: generated.latencyMs,
      });
      return 'ai';
    } catch (err) {
      const mapped = mapAiErrorToSummaryError(err);
      this.capacity.recordTransientProviderFailure(mapped.code);
      if (
        mapped.code === 'FACTUAL_VALIDATION_FAILED' ||
        mapped.code === 'UNSUPPORTED_CLAIM' ||
        mapped.code === 'INVALID_SCHEMA'
      ) {
        this.metrics.recordValidationFailure();
      }

      if (mapped.isRetryable && !isFinalAttempt) {
        await this.repo.releaseFailureClaim({
          inningsId,
          claimToken,
          errorCode: mapped.code,
          nextRetryAt: new Date(Date.now() + 2000),
        });
        throw mapped;
      }

      this.logger.warn(
        { inningsId, code: mapped.code, isFinalAttempt },
        'Persisting deterministic 3-highlight fallback innings summary',
      );
      return this.persistFallback({
        inningsId,
        claimToken,
        facts,
        sourceFactsRecord,
        errorCode: mapped.code,
      });
    }
  }

  private async persistFallback(params: {
    inningsId: string;
    claimToken: string;
    facts: InningsSummaryFacts;
    sourceFactsRecord: Record<string, unknown>;
    errorCode: string;
  }): Promise<'fallback'> {
    const fb = buildDeterministicSummary(params.facts);
    await this.repo.persistFallbackSummary({
      inningsId: params.inningsId,
      claimToken: params.claimToken,
      matchId: params.facts.matchId,
      cycleNumber: params.facts.cycleNumber,
      inningsNumber: params.facts.inningsNumber,
      teamName: params.facts.battingTeamName,
      runs: params.facts.runs,
      wickets: params.facts.wickets,
      overs: params.facts.overs,
      summary: fb.summary,
      highlights: fb.highlights,
      sourceSeq: params.facts.sourceSeq,
      sourceFacts: params.sourceFactsRecord,
      errorCode: params.errorCode,
      nextRetryAt: new Date(Date.now() + 60_000),
    });
    this.metrics.recordFallback();
    return 'fallback';
  }
}

export class SummaryWorkerRunner {
  private readonly worker: Worker<SummaryJobData, void, string>;
  private readonly connection: ConnectionOptions;
  private readonly logger: pino.Logger;

  constructor(options: {
    redisUrl: string;
    concurrency: number;
    processor: SummaryJobProcessor;
    logger: pino.Logger;
  }) {
    this.logger = options.logger;
    this.connection = createBullMqRedisConnection(options.redisUrl);

    this.worker = new Worker<SummaryJobData, void, string>(
      DEFAULT_SUMMARY_QUEUE_NAME,
      async (job: Job<SummaryJobData, void, string>) => {
        const maxAttempts =
          typeof job.opts.attempts === 'number' && job.opts.attempts > 0 ? job.opts.attempts : 3;
        await options.processor.processJob({
          data: job.data,
          attemptsMade: job.attemptsMade,
          maxAttempts,
        });
      },
      {
        connection: this.connection,
        concurrency: options.concurrency,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.warn(
        { jobId: job?.id, inningsId: job?.data?.inningsId, err: err.message },
        'BullMQ summary job attempt failed',
      );
    });
  }

  public async stop(): Promise<void> {
    await this.worker.close();
    this.logger.info('BullMQ innings summary worker closed');
  }
}
