import type { LeaderboardResponse, LeaderboardScope } from '@krikbuzz/shared';
import { apiClient } from './apiClient';

export async function fetchMatchLeaderboard(
  matchId: string,
  options: {
    scope?: LeaderboardScope;
    cycle?: number;
    page?: number;
    limit?: number;
  } = {},
): Promise<LeaderboardResponse> {
  const params: Record<string, string | number> = {
    scope: options.scope ?? 'current',
    page: options.page ?? 1,
    limit: options.limit ?? 25,
  };
  if (options.cycle !== undefined) {
    params['cycle'] = options.cycle;
  }

  const response = await apiClient.get<LeaderboardResponse>(
    `/matches/${encodeURIComponent(matchId)}/leaderboard`,
    { params },
  );
  return response.data;
}
