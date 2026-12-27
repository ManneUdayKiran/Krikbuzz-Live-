import {
  assertChatTargetValid,
  ChatRepositoryError,
  createApprovedChatMessageTransactional,
  findApprovedChatHistory,
  findExistingIdempotentChatMessage,
} from '@krikbuzz/database';
import type { ChatHistoryResponse, ChatMessageDto, ModerationCategory } from '@krikbuzz/shared';
import { getEnv } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  ChatRateLimitError,
  defaultChatRateLimiter,
  type ChatRateLimitCheckResult,
  type ChatSlidingWindowRateLimiter,
} from '../../middleware/chat-rate-limit.js';
import { AppError } from '../../utils/AppError.js';
import { logChatModerationAsync } from '../../utils/admin-telemetry.js';
import { ModerationBlockedError, ModerationService } from '../moderation/moderation.service.js';

export interface ChatStoreAdapter {
  assertChatTargetValid(params: { matchId: string; replyToId?: string }): Promise<void>;
  findExistingIdempotentChatMessage(params: {
    matchId: string;
    userId: string;
    clientMessageId: string;
    text: string;
    replyToId?: string;
  }): Promise<ChatMessageDto | null>;
  createApprovedChatMessageTransactional(params: {
    matchId: string;
    userId: string;
    text: string;
    moderationCategory: ModerationCategory;
    replyToId?: string;
    clientMessageId?: string;
  }): Promise<{ message: ChatMessageDto; deduplicated: boolean }>;
  findApprovedChatHistory(params: {
    matchId: string;
    before?: number;
    since?: number;
    limit?: number;
  }): Promise<ChatHistoryResponse>;
}

const defaultStore: ChatStoreAdapter = {
  assertChatTargetValid: (params) => assertChatTargetValid(params),
  findExistingIdempotentChatMessage: (params) => findExistingIdempotentChatMessage(params),
  createApprovedChatMessageTransactional: (params) =>
    createApprovedChatMessageTransactional(params),
  findApprovedChatHistory: (params) => findApprovedChatHistory(params),
};

export interface SendMessageCommand {
  matchId: string;
  userId: string;
  text: string;
  replyToId?: string;
  clientMessageId?: string;
  requestId?: string;
}

export interface SendMessageOutcome {
  message: ChatMessageDto;
  deduplicated: boolean;
  rateLimit?: ChatRateLimitCheckResult;
}

export class ChatService {
  private readonly store: ChatStoreAdapter;
  private readonly moderation: ModerationService;
  private readonly rateLimiter: ChatSlidingWindowRateLimiter;

  constructor(options?: {
    store?: ChatStoreAdapter;
    moderation?: ModerationService;
    rateLimiter?: ChatSlidingWindowRateLimiter;
  }) {
    this.store = options?.store ?? defaultStore;
    this.moderation = options?.moderation ?? new ModerationService();
    this.rateLimiter = options?.rateLimiter ?? defaultChatRateLimiter;
  }

  public getModerationMetrics() {
    return this.moderation.getMetricsSnapshot();
  }

  private mapDomainError(err: unknown): never {
    if (err instanceof ChatRepositoryError) {
      throw new AppError(err.statusCode, err.code, err.message);
    }
    throw err;
  }

  public async getHistory(params: {
    matchId: string;
    before?: number;
    since?: number;
    limit?: number;
  }): Promise<ChatHistoryResponse> {
    try {
      return await this.store.findApprovedChatHistory(params);
    } catch (error) {
      this.mapDomainError(error);
    }
  }

  public async sendMessage(cmd: SendMessageCommand): Promise<SendMessageOutcome> {
    try {
      // Step 1: Validate match & reply target before consuming rate-limit quota or LLM budget.
      await this.store.assertChatTargetValid({
        matchId: cmd.matchId,
        replyToId: cmd.replyToId,
      });

      // Step 2: Return already committed message on safe idempotent client retries.
      if (cmd.clientMessageId) {
        const existing = await this.store.findExistingIdempotentChatMessage({
          matchId: cmd.matchId,
          userId: cmd.userId,
          clientMessageId: cmd.clientMessageId,
          text: cmd.text,
          replyToId: cmd.replyToId,
        });
        if (existing) {
          return { message: existing, deduplicated: true };
        }
      }

      // Step 3: Enforce distributed sliding-window rate limit before invoking AI moderation.
      const rateResult = await this.rateLimiter.consumeAttempt(cmd.userId);
      if (!rateResult.allowed) {
        this.moderation.recordRateLimited();
        logChatModerationAsync({
          matchId: cmd.matchId,
          status: 'RATE_LIMITED',
          source: 'SYSTEM',
        });
        const env = getEnv();
        throw new ChatRateLimitError(
          rateResult.retryAfterSeconds,
          rateResult.limit,
          env.CHAT_RATE_LIMIT_WINDOW_MS,
        );
      }

      // Step 4: Moderate outside any DB transaction so LLM latency never holds locks.
      const modStartedAt = Date.now();
      let modDecision;
      try {
        modDecision = await this.moderation.moderateMessage(cmd.text, {
          requestId: cmd.requestId,
          matchId: cmd.matchId,
        });
      } catch (modErr) {
        if (modErr instanceof AppError && modErr.statusCode >= 500) {
          logChatModerationAsync({
            matchId: cmd.matchId,
            status: 'PROVIDER_FAILED',
            source: 'GROQ',
            latencyMs: Date.now() - modStartedAt,
          });
        }
        throw modErr;
      }

      const modLatencyMs = Date.now() - modStartedAt;
      if (!modDecision.allowed) {
        logChatModerationAsync({
          matchId: cmd.matchId,
          status: 'BLOCKED',
          source: modDecision.source === 'local' ? 'LOCAL' : 'GROQ',
          category: modDecision.category,
          latencyMs: modLatencyMs,
        });
        throw new ModerationBlockedError(modDecision.category);
      }

      logChatModerationAsync({
        matchId: cmd.matchId,
        status: 'APPROVED',
        source: 'GROQ',
        category: modDecision.category,
        latencyMs: modLatencyMs,
      });

      // Step 5: Persist approved message + independent chatSeq + CHAT_APPROVED outbox atomically.
      const persistStart = Date.now();
      const persisted = await this.store.createApprovedChatMessageTransactional({
        matchId: cmd.matchId,
        userId: cmd.userId,
        text: cmd.text,
        moderationCategory: modDecision.category,
        replyToId: cmd.replyToId,
        clientMessageId: cmd.clientMessageId,
      });
      this.moderation.recordPersistDuration(Date.now() - persistStart);

      logger.info(
        {
          requestId: cmd.requestId,
          matchId: cmd.matchId,
          messageId: persisted.message.id,
          chatSeq: persisted.message.chatSeq,
          deduplicated: persisted.deduplicated,
        },
        'Fan chat message approved and persisted',
      );

      return {
        message: persisted.message,
        deduplicated: persisted.deduplicated,
        rateLimit: rateResult,
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      this.mapDomainError(error);
    }
  }
}

export const chatService = new ChatService();
