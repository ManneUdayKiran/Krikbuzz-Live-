import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/AppError.js';
import { askQueryOptionsSchema, askQuestionRequestSchema } from './ask.schemas.js';
import { askMatchService, type AskMatchService } from './ask.service.js';

function resolveOwnerKey(req: Request): string {
  if (req.user?.id) {
    return `user:${req.user.id}`;
  }
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return `guest:${ip}`;
}

export class AskController {
  private readonly service: AskMatchService;

  constructor(service: AskMatchService = askMatchService) {
    this.service = service;
  }

  public postAsk = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = req.params['id'];
      if (!matchId || matchId.trim().length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'matchId parameter is required');
      }

      const bodyParsed = askQuestionRequestSchema.safeParse(req.body);
      if (!bodyParsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          bodyParsed.error.issues[0]?.message ?? 'Invalid Ask the Match request body',
        );
      }

      const queryParsed = askQueryOptionsSchema.safeParse(req.query);
      if (!queryParsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters');
      }

      const result = await this.service.askQuestion({
        matchId: matchId.trim(),
        question: bodyParsed.data.question,
        conversationId: bodyParsed.data.conversationId,
        ownerKey: resolveOwnerKey(req),
        includeEvidence: queryParsed.data.includeEvidence,
      });

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  public deleteContext = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const conversationId = req.params['conversationId'];
      if (!conversationId || conversationId.trim().length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'conversationId is required');
      }
      await this.service.clearConversation({
        conversationId: conversationId.trim(),
        ownerKey: resolveOwnerKey(req),
      });
      res.status(200).json({ cleared: true });
    } catch (err) {
      next(err);
    }
  };
}

export const askController = new AskController();
