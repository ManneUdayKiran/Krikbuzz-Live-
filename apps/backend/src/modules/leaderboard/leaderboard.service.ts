import { findMatchById, getLeaderboardPaginated } from '@krikbuzz/database';
import type { LeaderboardResponse, LeaderboardScope } from '@krikbuzz/shared';
import { AppError } from '../../utils/AppError.js';

export class LeaderboardService {
  public async getMatchLeaderboard(params: {
    matchId: string;
    scope: LeaderboardScope;
    cycle?: number | undefined;
    page: number;
    limit: number;
  }): Promise<LeaderboardResponse> {
    const match = await findMatchById(params.matchId);
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" was not found`);
    }

    const res = await getLeaderboardPaginated({
      matchId: params.matchId,
      scope: params.scope,
      cycleNumber: params.cycle,
      page: params.page,
      limit: params.limit,
    });

    const hasMore = params.page * params.limit < res.totalUsers;
    return {
      matchId: params.matchId,
      scope: params.scope,
      cycle: res.cycle,
      page: params.page,
      limit: params.limit,
      totalUsers: res.totalUsers,
      hasMore,
      leaderboard: res.entries,
    };
  }
}

export const leaderboardService = new LeaderboardService();
