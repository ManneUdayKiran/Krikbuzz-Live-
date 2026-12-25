import { randomUUID } from 'node:crypto';
import {
  buildCommentaryFacts,
  generateFallbackCommentary,
  mapAiServiceErrorToCommentaryError,
  type CommentaryFacts,
  type CommentaryGenerationError,
  type CommentaryGenerationSuccess,
} from '@krikbuzz/ai';
import {
  acquireBallCommentaryClaim,
  loadAuthoritativeBallForCommentary,
  persistAiCommentaryTransactional,
  persistFallbackCommentaryTransactional,
  releaseCommentaryClaimOnRetryableFailure,
  type AuthoritativeBallRecord,
} from '@krikbuzz/database';
import { DEFAULT_COMMENTARY_QUEUE_NAME } from '@krikbuzz/shared';
import { Worker, type ConnectionOptions, type Job } from 'bullmq';
import type pino from 'pino';
import { createBullMqRedisConnection, type CommentaryJobData } from '../queues/commentary.queue.js';
import type { CommentaryMetricsService } from '../services/commentary-metrics.service.js';
import type { ProviderCapacityService } from '../services/provider-capacity.service.js';

export interface CommentaryGeneratorInterface {
  generate(facts: CommentaryFacts): Promise<CommentaryGenerationSuccess>;
}

export interface CommentaryProcessorStore {
  loadBall(ballId: string): Promise<AuthoritativeBallRecord | null>;
  acquireClaim(params: {
    ballId: string;
    claimToken: string;
    leaseMs: number;
    allowFallbackUpgrade?: boolean;
  }): Promise<boolean>;
  persistAiSuccess(params: {
    ballId: string;
    claimToken: string;
    commentary: string;
    model: string;
    inputTokens?: number | null;
    outputTokens?: number | null;
    latencyMs?: number | null;
    cycle: number;
    innings: number;
  }): Promise<{ persisted: boolean; version: number; seq: number | null }>;
  persistFallback(params: {
    ballId: string;
    claimToken: string;
    commentary: string;
    errorCode: string;
    nextRetryAt: Date | null;
    cycle: number;
    innings: number;
  }): Promise<{ persisted: boolean; version: number; seq: number | null }>;
  releaseRetryableFailure(params: {
    ballId: string;
    claimToken: string;
    errorCode: string;
    nextRetryAt: Date;
  }): Promise<void>;
}

export const defaultCommentaryProcessorStore: CommentaryProcessorStore = {
  loadBall: (ballId) => loadAuthoritativeBallForCommentary(ballId),
  acquireClaim: (params) => acquireBallCommentaryClaim(params),
  persistAiSuccess: (params) => persistAiCommentaryTransactional(params),
  persistFallback: (params) => persistFallbackCommentaryTransactional(params),
  releaseRetryableFailure: (params) => releaseCommentaryClaimOnRetryableFailure(params),
};

export interface CommentaryJobExecutionResult {
  outcome:
    | 'completed_ai'
    | 'fallback_applied'
    | 'already_completed'
    | 'claim_skipped'
    | 'missing_ball'
    | 'retry_scheduled';
  seq?: number;
  version?: number;
  errorCode?: string;
}

export class CommentaryJobProcessor {
  private readonly store: CommentaryProcessorStore;
  private readonly generator: CommentaryGeneratorInterface;
  private readonly capacity: ProviderCapacityService;
  private readonly metrics: CommentaryMetricsService;
  private readonly claimLeaseMs: number;
  private readonly recoveryRetryDelayMs: number;
  private readonly logger: pino.Logger;

  constructor(options: {
    store?: CommentaryProcessorStore;
    generator: CommentaryGeneratorInterface;
    capacity: ProviderCapacityService;
    metrics: CommentaryMetricsService;
    claimLeaseMs?: number;
    recoveryRetryDelayMs?: number;
    logger: pino.Logger;
  }) {
    this.store = options.store ?? defaultCommentaryProcessorStore;
    this.generator = options.generator;
    this.capacity = options.capacity;
    this.metrics = options.metrics;
    this.claimLeaseMs = options.claimLeaseMs ?? 20_000;
    this.recoveryRetryDelayMs = options.recoveryRetryDelayMs ?? 60_000;
    this.logger = options.logger;
  }

  public async processDeliveryJob(params: {
    data: CommentaryJobData;
    attemptsMade: number;
    maxAttempts: number;
  }): Promise<CommentaryJobExecutionResult> {
    const ball = await this.store.loadBall(params.data.ballId);
    if (!ball) {
      this.logger.warn(
        { ballId: params.data.ballId, seq: params.data.seq },
        'Commentary job skipped: authoritative ball record not found',
      );
      return { outcome: 'missing_ball' };
    }

    if (ball.matchId !== params.data.matchId || ball.seq !== params.data.seq) {
      this.logger.warn(
        {
          ballId: ball.id,
          expectedMatchId: ball.matchId,
          jobMatchId: params.data.matchId,
          expectedSeq: ball.seq,
          jobSeq: params.data.seq,
        },
        'Commentary job identity mismatch ignored cleanly',
      );
      return { outcome: 'already_completed', seq: ball.seq };
    }

    if (ball.commentaryStatus === 'COMPLETED' && ball.commentarySource === 'ai') {
      return {
        outcome: 'already_completed',
        seq: ball.seq,
        version: ball.commentaryVersion,
      };
    }

    const wasFallback = ball.commentaryStatus === 'FALLBACK';
    const claimToken = randomUUID();
    const claimed = await this.store.acquireClaim({
      ballId: ball.id,
      claimToken,
      leaseMs: this.claimLeaseMs,
      allowFallbackUpgrade: Boolean(params.data.allowFallbackUpgrade) || wasFallback,
    });

    if (!claimed) {
      return { outcome: 'claim_skipped', seq: ball.seq };
    }

    const facts = buildCommentaryFacts(ball);
    const gate = this.capacity.canRequest();

    if (!gate.allowed) {
      const code = gate.reason ?? 'CIRCUIT_OPEN';
      const fallbackText = generateFallbackCommentary(facts);
      const saved = await this.store.persistFallback({
        ballId: ball.id,
        claimToken,
        commentary: fallbackText,
        errorCode: code,
        nextRetryAt: new Date(gate.retryAtMs ?? Date.now() + this.recoveryRetryDelayMs),
        cycle: ball.cycle,
        innings: ball.innings,
      });
      this.metrics.recordFallback();
      return {
        outcome: 'fallback_applied',
        seq: ball.seq,
        version: saved.version,
        errorCode: code,
      };
    }

    this.capacity.recordRequestStarted();
    this.metrics.recordRequestAttempt();

    try {
      // Invoke Groq OUTSIDE any database transaction
      const aiResult = await this.generator.generate(facts);
      const saved = await this.store.persistAiSuccess({
        ballId: ball.id,
        claimToken,
        commentary: aiResult.commentary,
        model: aiResult.model,
        inputTokens: aiResult.inputTokens,
        outputTokens: aiResult.outputTokens,
        latencyMs: aiResult.latencyMs,
        cycle: ball.cycle,
        innings: ball.innings,
      });

      this.capacity.recordSuccess();
      const deliveryLagMs = Math.max(0, Date.now() - ball.occurredAt.getTime());
      if (saved.persisted) {
        this.metrics.recordSuccess({
          latencyMs: aiResult.latencyMs,
          deliveryLagMs,
          inputTokens: aiResult.inputTokens,
          outputTokens: aiResult.outputTokens,
          isRecovery: wasFallback,
        });
      }

      return {
        outcome: saved.persisted ? 'completed_ai' : 'already_completed',
        seq: ball.seq,
        version: saved.version,
      };
    } catch (error) {
      const mapped: CommentaryGenerationError = mapAiServiceErrorToCommentaryError(error);
      this.metrics.recordJobFailure(mapped.code);
      this.capacity.recordTransientProviderFailure(mapped.code, Date.now(), mapped.retryAfterMs);

      const isFinalAttempt =
        !mapped.isRetryable || params.attemptsMade + 1 >= Math.max(1, params.maxAttempts);

      if (!isFinalAttempt) {
        this.metrics.recordRetry();
        await this.store.releaseRetryableFailure({
          ballId: ball.id,
          claimToken,
          errorCode: mapped.code,
          nextRetryAt: new Date(Date.now() + Math.max(1000, mapped.retryAfterMs ?? 2000)),
        });
        throw mapped;
      }

      // Apply traceable factual TEMPLATE fallback & keep future recovery eligible
      const retryDelay =
        mapped.code === 'MISSING_API_KEY' || mapped.code === 'PROVIDER_AUTH_ERROR'
          ? 300_000
          : this.recoveryRetryDelayMs;

      const fallbackText = generateFallbackCommentary(facts);
      const saved = await this.store.persistFallback({
        ballId: ball.id,
        claimToken,
        commentary: fallbackText,
        errorCode: mapped.code,
        nextRetryAt: new Date(Date.now() + (mapped.retryAfterMs ?? retryDelay)),
        cycle: ball.cycle,
        innings: ball.innings,
      });
      this.metrics.recordFallback();

      this.logger.warn(
        { ballId: ball.id, seq: ball.seq, errorCode: mapped.code, version: saved.version },
        'Applied deterministic template commentary fallback',
      );

      return {
        outcome: 'fallback_applied',
        seq: ball.seq,
        version: saved.version,
        errorCode: mapped.code,
      };
    }
  }
}

export class CommentaryWorkerRunner {
  private readonly worker: Worker<CommentaryJobData>;
  private readonly redisConnection;
  private readonly logger: pino.Logger;

  constructor(options: {
    redisUrl: string;
    queueName?: string;
    concurrency: number;
    processor: CommentaryJobProcessor;
    logger: pino.Logger;
  }) {
    this.logger = options.logger;
    this.redisConnection = createBullMqRedisConnection(options.redisUrl);
    this.redisConnection.on('error', (err: Error) => {
      this.logger.warn({ err: err.message }, 'BullMQ commentary worker Redis error');
    });

    this.worker = new Worker<CommentaryJobData>(
      options.queueName ?? DEFAULT_COMMENTARY_QUEUE_NAME,
      async (job: Job<CommentaryJobData>) => {
        const maxAttempts =
          typeof job.opts.attempts === 'number' && job.opts.attempts > 0 ? job.opts.attempts : 3;
        return options.processor.processDeliveryJob({
          data: job.data,
          attemptsMade: job.attemptsMade,
          maxAttempts,
        });
      },
      {
        connection: this.redisConnection as unknown as ConnectionOptions,
        concurrency: Math.max(1, options.concurrency),
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.warn(
        {
          jobId: job?.id,
          ballId: job?.data?.ballId,
          seq: job?.data?.seq,
          attemptsMade: job?.attemptsMade,
          err: err.message,
        },
        'BullMQ commentary job attempt failed',
      );
    });

    this.worker.on('error', (err) => {
      this.logger.warn({ err: err.message }, 'BullMQ commentary worker error');
    });
  }

  public async close(): Promise<void> {
    await this.worker.close();
    try {
      if (this.redisConnection.status === 'ready' || this.redisConnection.status === 'connecting') {
        await this.redisConnection.quit();
      } else {
        this.redisConnection.disconnect();
      }
    } catch {
      this.redisConnection.disconnect();
    }
  }
}
