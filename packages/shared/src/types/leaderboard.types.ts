export type LeaderboardScope = 'current' | 'all';

export interface PublicLeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  correctPredictions: number;
  adjacentPredictions: number;
  totalPredictions: number;
  accuracy: number;
}

export interface LeaderboardResponse {
  matchId: string;
  scope: LeaderboardScope;
  cycle: number | null;
  page: number;
  limit: number;
  totalUsers: number;
  hasMore: boolean;
  leaderboard: PublicLeaderboardEntry[];
}
