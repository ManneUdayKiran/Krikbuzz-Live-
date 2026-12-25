import {
  findMatchById,
  findMatchSummariesHistory,
  findMatchSummaryRecord,
  getSummaryDatabaseStats,
} from '@krikbuzz/database';
import type {
  InningsSummaryDto,
  InningsSummaryListResponse,
  SummaryAdminMetricsResponse,
} from '@krikbuzz/shared';
import { AppError } from '../../utils/AppError.js';
import { toInningsSummaryDto } from './summary.mapper.js';

export type SummaryFetchOutcome =
  | { kind: 'ready'; dto: InningsSummaryDto }
  | {
      kind: 'pending';
      body: { matchId: string; cycle: number; innings: number; status: 'PENDING'; message: string };
    }
  | { kind: 'empty'; body: { matchId: string; status: 'NONE_COMPLETED'; message: string } };

export class SummaryService {
  public async getSummary(params: {
    matchId: string;
    cycle?: number;
    innings?: number;
  }): Promise<SummaryFetchOutcome> {
    const match = await findMatchById(params.matchId);
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" not found`);
    }

    const row = await findMatchSummaryRecord({
      matchId: params.matchId,
      cycle: params.cycle,
      innings: params.innings,
    });

    if (!row) {
      return {
        kind: 'empty',
        body: {
          matchId: params.matchId,
          status: 'NONE_COMPLETED',
          message:
            params.cycle || params.innings
              ? 'The requested innings has not completed yet.'
              : 'No innings has completed yet in this match.',
        },
      };
    }

    if (row.status === 'PENDING' || row.status === 'PROCESSING') {
      return {
        kind: 'pending',
        body: {
          matchId: row.matchId,
          cycle: row.cycle,
          innings: row.inningsNumber,
          status: 'PENDING',
          message: 'The innings summary is being prepared.',
        },
      };
    }

    return {
      kind: 'ready',
      dto: toInningsSummaryDto(row),
    };
  }

  public async listSummaries(params: {
    matchId: string;
    limit: number;
    offset: number;
  }): Promise<InningsSummaryListResponse> {
    const match = await findMatchById(params.matchId);
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" not found`);
    }

    const { items, total } = await findMatchSummariesHistory({
      matchId: params.matchId,
      limit: params.limit,
      offset: params.offset,
    });

    return {
      matchId: params.matchId,
      summaries: items.map(toInningsSummaryDto),
      total,
    };
  }

  public async getAdminMetrics(): Promise<SummaryAdminMetricsResponse> {
    const dbStats = await getSummaryDatabaseStats();
    return {
      ...dbStats,
      runtime: {
        requestedCount: 0,
        succeededAiCount: dbStats.completedAiSummaries,
        fallbackCount: dbStats.fallbackSummaries,
        validationFailures: 0,
        duplicateSuppressions: 0,
        recoveryRuns: 0,
        backfillCount: 0,
        averageLatencyMs: 0,
        p95LatencyMs: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
      },
    };
  }
}

export const summaryService = new SummaryService();
