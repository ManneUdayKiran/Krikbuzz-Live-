import type { NextFunction, Request, Response } from 'express';
import { leaderboardQuerySchema } from '@krikbuzz/shared';
import { AppError } from '../../utils/AppError.js';
import { matchIdParamSchema } from '../matches/match.schemas.js';
import {
  leaderboardService as defaultService,
  type LeaderboardService,
} from './leaderboard.service.js';

export class LeaderboardController {
  private readonly service: LeaderboardService;

  constructor(service: LeaderboardService = defaultService) {
    this.service = service;
  }

  public getLeaderboard = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const parsedId = matchIdParamSchema.safeParse(req.params);
      if (!parsedId.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid match ID parameter');
      }

      const parsedQuery = leaderboardQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        const msg = parsedQuery.error.issues[0]?.message ?? 'Invalid leaderboard query parameters';
        throw new AppError(400, 'VALIDATION_ERROR', msg);
      }

      const data = await this.service.getMatchLeaderboard({
        matchId: parsedId.data.id,
        scope: parsedQuery.data.scope,
        cycle: parsedQuery.data.cycle,
        page: parsedQuery.data.page,
        limit: parsedQuery.data.limit,
      });

      res.status(200).json(data);
    } catch (error) {
      next(error);
    }
  };
}

export const leaderboardController = new LeaderboardController();
