import type { NextFunction, Request, Response } from 'express';
import { predictionHistoryQuerySchema, submitPredictionSchema } from '@krikbuzz/shared';
import { z } from 'zod';
import { AppError } from '../../utils/AppError.js';
import { matchIdParamSchema } from '../matches/match.schemas.js';
import {
  predictionService as defaultPredictionService,
  type PredictionService,
} from './prediction.service.js';

const optionalStatsCycleSchema = z.object({
  cycle: z.coerce.number().int().min(1).optional(),
});

export class PredictionController {
  private readonly service: PredictionService;

  constructor(service: PredictionService = defaultPredictionService) {
    this.service = service;
  }

  private parseMatchId(req: Request): string {
    const parsed = matchIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid match ID parameter');
    }
    return parsed.data.id;
  }

  public getAvailable = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const data = await this.service.getAvailability(matchId);
      res.status(200).json(data);
    } catch (error) {
      next(error);
    }
  };

  public submit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }

      const matchId = this.parseMatchId(req);
      const parsedBody = submitPredictionSchema.safeParse(req.body);
      if (!parsedBody.success) {
        const firstIssue = parsedBody.error.issues[0];
        const pathKey = String(firstIssue?.path[0] ?? '');
        const code =
          pathKey === 'bucket'
            ? 'INVALID_PREDICTION_BUCKET'
            : pathKey === 'over'
              ? 'INVALID_OVER_NUMBER'
              : pathKey === 'innings'
                ? 'INVALID_INNINGS_NUMBER'
                : 'VALIDATION_ERROR';
        throw new AppError(400, code, firstIssue?.message ?? 'Invalid prediction request');
      }

      let expectedCycle: number | undefined;
      const cycleHeader = req.header('x-match-cycle');
      if (cycleHeader !== undefined && cycleHeader.trim() !== '') {
        const parsedCycle = Number(cycleHeader);
        if (!Number.isInteger(parsedCycle) || parsedCycle < 1) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid x-match-cycle header');
        }
        expectedCycle = parsedCycle;
      }

      const result = await this.service.submitPrediction({
        userId: req.user.id,
        matchId,
        innings: parsedBody.data.innings,
        over: parsedBody.data.over,
        bucket: parsedBody.data.bucket,
        expectedCycle,
      });

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getMine = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }

      const matchId = this.parseMatchId(req);
      const parsedQuery = predictionHistoryQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        const msg = parsedQuery.error.issues[0]?.message ?? 'Invalid query parameters';
        throw new AppError(400, 'VALIDATION_ERROR', msg);
      }

      const result = await this.service.getMyPredictions({
        matchId,
        userId: req.user.id,
        ...parsedQuery.data,
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getMyStats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required');
      }

      const matchId = this.parseMatchId(req);
      const parsedQuery = optionalStatsCycleSchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters');
      }

      const result = await this.service.getMyStats({
        matchId,
        userId: req.user.id,
        cycle: parsedQuery.data.cycle,
      });

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export const predictionController = new PredictionController();
