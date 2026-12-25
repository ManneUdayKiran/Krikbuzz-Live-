import type { NextFunction, Request, Response } from 'express';
import { chatHistoryQuerySchema, submitChatMessageSchema } from '@krikbuzz/shared';
import { ChatRateLimitError } from '../../middleware/chat-rate-limit.js';
import { AppError } from '../../utils/AppError.js';
import { matchIdParamSchema } from '../matches/match.schemas.js';
import { chatService as defaultChatService, type ChatService } from './chat.service.js';

export class ChatController {
  private readonly service: ChatService;

  constructor(service: ChatService = defaultChatService) {
    this.service = service;
  }

  private parseMatchId(req: Request): string {
    const parsed = matchIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid match ID parameter');
    }
    return parsed.data.id;
  }

  public getHistory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const parsedQuery = chatHistoryQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsedQuery.error.issues[0]?.message ?? 'Invalid chat history query parameters',
        );
      }

      const history = await this.service.getHistory({
        matchId,
        before: parsedQuery.data.before,
        since: parsedQuery.data.since,
        limit: parsedQuery.data.limit,
      });

      res.status(200).json(history);
    } catch (error) {
      next(error);
    }
  };

  public postMessage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }

      const matchId = this.parseMatchId(req);
      const parsedBody = submitChatMessageSchema.safeParse(req.body);
      if (!parsedBody.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsedBody.error.issues[0]?.message ?? 'Invalid chat message payload',
        );
      }

      const outcome = await this.service.sendMessage({
        matchId,
        userId: req.user.id,
        text: parsedBody.data.text,
        replyToId: parsedBody.data.replyToId,
        clientMessageId: parsedBody.data.clientMessageId,
        requestId: req.requestId,
      });

      if (outcome.rateLimit) {
        res.setHeader('X-RateLimit-Limit', String(outcome.rateLimit.limit));
        res.setHeader('X-RateLimit-Remaining', String(outcome.rateLimit.remaining));
      }

      res.status(201).json({ message: outcome.message });
    } catch (error) {
      if (error instanceof ChatRateLimitError) {
        res.setHeader('Retry-After', String(error.retryAfterSeconds));
        res.setHeader('X-RateLimit-Limit', String(Number(process.env['CHAT_RATE_LIMIT_MAX']) || 5));
        res.setHeader('X-RateLimit-Remaining', '0');
      }
      next(error);
    }
  };
}

export const chatController = new ChatController();
