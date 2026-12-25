import { AiServiceError } from '@krikbuzz/ai';
import { AppError } from '../../utils/AppError.js';
import { logger } from '../../config/logger.js';
import { GroqModerationProvider } from './groq-moderation.provider.js';
import { evaluateLocalModeration } from './local-moderation.js';
import type {
  BlockedModerationCategory,
  ModerationMetricsSnapshot,
  ModerationProvider,
  ModerationServiceResult,
} from './moderation.types.js';

export class ModerationBlockedError extends AppError {
  public readonly category: BlockedModerationCategory;

  constructor(category: BlockedModerationCategory) {
    super(422, 'MESSAGE_BLOCKED', 'Your message violates the chat guidelines.');
    this.name = 'ModerationBlockedError';
    this.category = category;
  }
}

export class ModerationService {
  private readonly provider: ModerationProvider;

  private totalAttempts = 0;
  private approvedCount = 0;
  private localBlockedCount = 0;
  private llmBlockedCount = 0;
  private providerFailureCount = 0;
  private rateLimitedCount = 0;
  private persistedCount = 0;
  private duplicateBroadcastSuppressed = 0;
  private readonly persistDurations: number[] = [];
  private readonly broadcastDurations: number[] = [];

  constructor(provider: ModerationProvider = new GroqModerationProvider()) {
    this.provider = provider;
  }

  public recordRateLimited(): void {
    this.rateLimitedCount += 1;
  }

  public recordPersistDuration(ms: number): void {
    this.persistedCount += 1;
    this.persistDurations.push(ms);
    if (this.persistDurations.length > 200) {
      this.persistDurations.shift();
    }
  }

  public recordBroadcastDuration(ms: number): void {
    this.broadcastDurations.push(ms);
    if (this.broadcastDurations.length > 200) {
      this.broadcastDurations.shift();
    }
  }

  public recordDuplicateSuppressed(): void {
    this.duplicateBroadcastSuppressed += 1;
  }

  public getMetricsSnapshot(): ModerationMetricsSnapshot {
    const avg = (arr: number[]): number =>
      arr.length === 0 ? 0 : Number((arr.reduce((sum, v) => sum + v, 0) / arr.length).toFixed(2));

    return {
      totalAttempts: this.totalAttempts,
      approvedCount: this.approvedCount,
      localBlockedCount: this.localBlockedCount,
      llmBlockedCount: this.llmBlockedCount,
      providerFailureCount: this.providerFailureCount,
      rateLimitedCount: this.rateLimitedCount,
      persistedCount: this.persistedCount,
      broadcastDurationAvgMs: avg(this.broadcastDurations),
      persistDurationAvgMs: avg(this.persistDurations),
      duplicateBroadcastSuppressed: this.duplicateBroadcastSuppressed,
    };
  }

  /**
   * Evaluates a trimmed display message through local heuristics first, then mandatory LLM review.
   * Never exposes or logs raw blocked text and translates provider failures to HTTP 503.
   */
  public async moderateMessage(
    trimmedDisplayText: string,
    context?: { requestId?: string; matchId?: string },
  ): Promise<ModerationServiceResult> {
    this.totalAttempts += 1;
    const localResult = evaluateLocalModeration(trimmedDisplayText);

    if (localResult.decision === 'BLOCK') {
      this.localBlockedCount += 1;
      logger.info(
        {
          requestId: context?.requestId,
          matchId: context?.matchId,
          source: 'local',
          category: localResult.category,
        },
        'Chat message blocked by local moderation layer',
      );
      return {
        allowed: false,
        category: localResult.category,
        source: 'local',
      };
    }

    try {
      const decision = await this.provider.classify({
        displayText: trimmedDisplayText,
        normalizedText: localResult.normalizedText,
      });

      if (!decision.allowed) {
        this.llmBlockedCount += 1;
        const blockedCategory = decision.category as BlockedModerationCategory;
        logger.info(
          {
            requestId: context?.requestId,
            matchId: context?.matchId,
            source: 'groq',
            category: blockedCategory,
          },
          'Chat message blocked by AI moderation layer',
        );
        return {
          allowed: false,
          category: blockedCategory,
          source: 'groq',
        };
      }

      this.approvedCount += 1;
      return {
        allowed: true,
        category: 'SAFE',
        source: 'groq',
      };
    } catch (error) {
      this.providerFailureCount += 1;
      const errCode = error instanceof AiServiceError ? error.code : 'PROVIDER_ERROR';
      logger.warn(
        {
          requestId: context?.requestId,
          matchId: context?.matchId,
          aiErrorCode: errCode,
        },
        'AI moderation unavailable',
      );
      throw new AppError(
        503,
        'MODERATION_UNAVAILABLE',
        'Chat moderation is temporarily unavailable. Please try again.',
      );
    }
  }
}
