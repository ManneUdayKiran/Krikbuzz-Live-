import {
  PredictionDomainError,
  findMatchById,
  getAvailablePredictionForMatch,
  getUserPredictionHistory,
  getUserPredictionStats,
  Prisma,
  submitOverPredictionTransactional,
} from '@krikbuzz/database';
import type { PredictionBucket, PredictionStatus } from '@krikbuzz/shared';
import { AppError } from '../../utils/AppError.js';

function mapPredictionDatabaseError(err: unknown): never {
  if (err instanceof PredictionDomainError) {
    throw new AppError(err.statusCode, err.code, err.message);
  }
  if (
    err instanceof Prisma.PrismaClientInitializationError ||
    (err instanceof Prisma.PrismaClientKnownRequestError &&
      ['P1001', 'P1002', 'P1008'].includes(err.code)) ||
    (err instanceof Error &&
      /can't reach database|connection refused|ECONNREFUSED/i.test(err.message))
  ) {
    throw new AppError(
      503,
      'PREDICTION_SERVICE_UNAVAILABLE',
      'Prediction database service is temporarily unavailable',
    );
  }
  throw err;
}

export class PredictionService {
  public async getAvailability(matchId: string) {
    try {
      return await getAvailablePredictionForMatch(matchId);
    } catch (err) {
      mapPredictionDatabaseError(err);
    }
  }

  public async submitPrediction(params: {
    userId: string;
    matchId: string;
    innings: number;
    over: number;
    bucket: PredictionBucket;
    expectedCycle?: number | undefined;
  }) {
    try {
      const prediction = await submitOverPredictionTransactional({
        userId: params.userId,
        matchId: params.matchId,
        inningsNumber: params.innings,
        overNumber: params.over,
        bucket: params.bucket,
        expectedCycle: params.expectedCycle,
      });

      return {
        prediction,
        message: 'Prediction submitted successfully',
      };
    } catch (err) {
      mapPredictionDatabaseError(err);
    }
  }

  public async getMyPredictions(params: {
    matchId: string;
    userId: string;
    cycle?: number | undefined;
    innings?: number | undefined;
    status?: PredictionStatus | undefined;
    limit?: number;
    cursor?: string | undefined;
  }) {
    try {
      const match = await findMatchById(params.matchId);
      if (!match) {
        throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" was not found`);
      }

      const result = await getUserPredictionHistory({
        matchId: params.matchId,
        userId: params.userId,
        cycleNumber: params.cycle,
        inningsNumber: params.innings,
        status: params.status,
        limit: params.limit ?? 25,
        cursor: params.cursor,
      });

      return {
        matchId: params.matchId,
        ...result,
      };
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      mapPredictionDatabaseError(err);
    }
  }

  public async getMyStats(params: { matchId: string; userId: string; cycle?: number | undefined }) {
    try {
      const match = await findMatchById(params.matchId);
      if (!match) {
        throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" was not found`);
      }

      return await getUserPredictionStats({
        matchId: params.matchId,
        userId: params.userId,
        cycleNumber: params.cycle,
      });
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      mapPredictionDatabaseError(err);
    }
  }
}

export const predictionService = new PredictionService();
