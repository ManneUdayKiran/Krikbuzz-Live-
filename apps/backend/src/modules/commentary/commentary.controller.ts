import type { NextFunction, Request, Response } from 'express';
import { commentaryRangeQuerySchema } from '@krikbuzz/shared';
import { AppError } from '../../utils/AppError.js';
import { matchIdParamSchema } from '../matches/match.schemas.js';
import {
  commentaryService as defaultCommentaryService,
  type CommentaryService,
} from './commentary.service.js';

export class CommentaryController {
  private readonly service: CommentaryService;

  constructor(service: CommentaryService = defaultCommentaryService) {
    this.service = service;
  }

  public getRange = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsedParam = matchIdParamSchema.safeParse(req.params);
      if (!parsedParam.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid match ID parameter');
      }

      const parsedQuery = commentaryRangeQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsedQuery.error.issues[0]?.message ?? 'Invalid commentary sequence range query',
        );
      }

      const result = await this.service.getCommentariesInRange({
        matchId: parsedParam.data.id,
        fromSeq: parsedQuery.data.fromSeq,
        toSeq: parsedQuery.data.toSeq,
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export const commentaryController = new CommentaryController();
