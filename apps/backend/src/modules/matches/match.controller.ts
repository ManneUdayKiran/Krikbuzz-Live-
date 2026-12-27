import type { NextFunction, Request, Response } from 'express';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/AppError.js';
import { logAdminAuditAsync } from '../../utils/admin-telemetry.js';
import {
  ballsReplayQuerySchema,
  matchHistoryQuerySchema,
  matchIdParamSchema,
  optionalCycleInningsQuerySchema,
} from './match.schemas.js';
import { matchService as defaultMatchService, type MatchService } from './match.service.js';

const REPLAY_STREAM_BATCH_SIZE = 500;

export class MatchController {
  private readonly service: MatchService;

  constructor(service: MatchService = defaultMatchService) {
    this.service = service;
  }

  private parseMatchId(req: Request): string {
    const parsed = matchIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid match ID parameter');
    }
    return parsed.data.id;
  }

  public listMatches = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = await this.service.listMatches();
      res.status(200).json(payload);
    } catch (error) {
      next(error);
    }
  };

  public getMatchSnapshot = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const snapshot = await this.service.getMatchSnapshot(matchId);
      res.status(200).json(snapshot);
    } catch (error) {
      next(error);
    }
  };

  public getBallsSince = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const parsedQuery = ballsReplayQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        const message = parsedQuery.error.issues[0]?.message ?? 'Invalid since cursor';
        throw new AppError(400, 'VALIDATION_ERROR', message);
      }

      const { watermark, ballsPerOver } = await this.service.getReplayWatermark(matchId);
      let cursor = parsedQuery.data.since;

      if (cursor >= watermark) {
        res.status(200).json({ balls: [] });
        return;
      }

      let disconnected = false;
      const onClose = () => {
        disconnected = true;
      };
      req.on('close', onClose);

      try {
        res.status(200);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.write('{"balls":[');

        let firstWritten = false;
        while (!disconnected && cursor < watermark) {
          const batch = await this.service.getBallsBatchSince({
            matchId,
            afterSeq: cursor,
            watermarkSeq: watermark,
            ballsPerOver,
            batchSize: REPLAY_STREAM_BATCH_SIZE,
          });

          if (batch.events.length === 0) {
            break;
          }

          for (const event of batch.events) {
            if (disconnected) {
              break;
            }
            const chunk = `${firstWritten ? ',' : ''}${JSON.stringify(event)}`;
            res.write(chunk);
            firstWritten = true;
          }

          cursor = batch.lastSeq;
          if (!batch.hasMore) {
            break;
          }
        }

        if (!disconnected) {
          res.write(']}');
          res.end();
        }
      } finally {
        req.off('close', onClose);
      }
    } catch (error) {
      if (!res.headersSent) {
        next(error);
      } else {
        logger.error(
          { requestId: req.requestId, err: error instanceof Error ? error.message : String(error) },
          'Error while streaming replay balls response',
        );
        res.end();
      }
    }
  };

  public getScorecard = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const parsedQuery = optionalCycleInningsQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters');
      }
      const scorecard = await this.service.getScorecard(matchId, parsedQuery.data.cycle);
      res.status(200).json(scorecard);
    } catch (error) {
      next(error);
    }
  };

  public getOvers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const parsedQuery = optionalCycleInningsQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters');
      }
      const overs = await this.service.getOvers(
        matchId,
        parsedQuery.data.cycle,
        parsedQuery.data.innings,
      );
      res.status(200).json(overs);
    } catch (error) {
      next(error);
    }
  };

  public getInnings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const parsedQuery = optionalCycleInningsQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters');
      }
      const innings = await this.service.getInnings(matchId, parsedQuery.data.cycle);
      res.status(200).json(innings);
    } catch (error) {
      next(error);
    }
  };

  public getCommentaryHistory = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const parsedQuery = matchHistoryQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        const message = parsedQuery.error.issues[0]?.message ?? 'Invalid history query parameters';
        throw new AppError(400, 'VALIDATION_ERROR', message);
      }
      const history = await this.service.getCommentaryHistory(matchId, parsedQuery.data);
      res.status(200).json(history);
    } catch (error) {
      next(error);
    }
  };

  public getAnalytics = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const parsedQuery = optionalCycleInningsQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters');
      }
      const analytics = await this.service.getAnalytics(matchId, parsedQuery.data.cycle);
      res.status(200).json(analytics);
    } catch (error) {
      next(error);
    }
  };

  public getMatchInfo = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      const parsedQuery = optionalCycleInningsQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters');
      }
      const info = await this.service.getMatchInfo(matchId, parsedQuery.data.cycle);
      res.status(200).json(info);
    } catch (error) {
      next(error);
    }
  };

  public simulateDelivery = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const matchId = this.parseMatchId(req);
      logger.info(
        { requestId: req.requestId, matchId, userId: req.user?.id },
        'Manual simulation requested',
      );
      const result = await this.service.simulateManualDelivery(matchId);
      if (req.user?.id) {
        logAdminAuditAsync({
          adminId: req.user.id,
          action: 'MANUAL_SIMULATE',
          targetType: 'MATCH',
          targetId: matchId,
          metadata: {
            seq: result.ball.seq,
            score: result.score,
            ...(req.requestId ? { requestId: req.requestId } : {}),
          },
        });
      }
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}

export const matchController = new MatchController();
