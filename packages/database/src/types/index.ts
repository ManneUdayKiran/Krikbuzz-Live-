import type { Ball, Innings, Match, MatchCycle, Over, Prediction, Team } from '@prisma/client';
import type { ModerationStatus, UserRole } from '@prisma/client';

export type TeamSummary = Pick<
  Team,
  'id' | 'name' | 'shortName' | 'countryCode' | 'primaryColor' | 'secondaryColor'
>;

export interface MatchWithTeams extends Match {
  teamA: TeamSummary;
  teamB: TeamSummary;
}

export interface CurrentMatchState {
  match: MatchWithTeams;
  currentCycle: MatchCycle | null;
  currentInnings: Innings | null;
  currentOver: Over | null;
}

export interface BallReplayOptions {
  batchSize?: number;
}

export type BallRecord = Ball;

export interface PredictionWithUser extends Prediction {
  user: {
    id: string;
    name: string;
  };
}

export type LeaderboardScope = 'cycle' | 'match';

export interface GetLeaderboardOptions {
  matchId: string;
  scope?: LeaderboardScope;
  cycleId?: string;
  limit?: number;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  totalPoints: number;
  correctPredictions: number;
  adjacentPredictions: number;
  totalScoredPredictions: number;
  accuracy: number;
  rank: number;
}

export interface ApprovedChatMessageRecord {
  id: string;
  matchId: string;
  userId: string;
  text: string;
  moderationStatus: ModerationStatus;
  createdAt: Date;
  approvedAt: Date | null;
  user: {
    id: string;
    name: string;
    role: UserRole;
  };
}
