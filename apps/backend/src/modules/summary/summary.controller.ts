import { summaryListQuerySchema, summaryLookupQuerySchema } from '@krikbuzz/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/AppError.js';
import { summaryService, type SummaryService } from './summary.service.js';

export class SummaryController {
  private readonly service: SummaryService;

  constructor(service: SummaryService = summaryService) {
    this.service = service;
  }

  public getSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = req.params['id'];
      if (!matchId || matchId.trim().length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'matchId is required');
      }

      const query = summaryLookupQuerySchema.safeParse(req.query);
      if (!query.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          query.error.issues[0]?.message ?? 'Invalid summary query parameters',
        );
      }

      const outcome = await this.service.getSummary({
        matchId: matchId.trim(),
        cycle: query.data.cycle,
        innings: query.data.innings,
      });

      if (outcome.kind === 'pending') {
        res.status(202).json(outcome.body);
        return;
      }
      if (outcome.kind === 'empty') {
        res.status(200).json(outcome.body);
        return;
      }
      res.status(200).json(outcome.dto);
    } catch (err) {
      next(err);
    }
  };

  public listSummaries = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = req.params['id'];
      if (!matchId || matchId.trim().length === 0) {
        throw new AppError(400, 'VALIDATION_ERROR', 'matchId is required');
      }

      const query = summaryListQuerySchema.safeParse(req.query);
      if (!query.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid pagination parameters');
      }

      const data = await this.service.listSummaries({
        matchId: matchId.trim(),
        limit: query.data.limit,
        offset: query.data.offset,
      });
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  };
}

export const summaryController = new SummaryController();
