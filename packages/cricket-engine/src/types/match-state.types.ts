import type { PredictionBucket } from '@krikbuzz/shared';
import type { CommittedBallData } from './delivery.types.js';

export type EnginePlayerRole = 'BATTER' | 'BOWLER' | 'ALL_ROUNDER' | 'WICKET_KEEPER';
export type EngineOverStatus = 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
export type EngineInningsStatus = 'NOT_STARTED' | 'LIVE' | 'COMPLETED';
export type EngineMatchResultType = 'WIN' | 'TIE' | 'NO_RESULT';

export type EngineDomainEvent =
  | 'BALL_CREATED'
  | 'COMMENTARY_REQUESTED'
  | 'OVER_COMPLETED'
  | 'OVER_ABANDONED'
  | 'PREDICTION_SCORING_REQUESTED'
  | 'INNINGS_COMPLETED'
  | 'SUMMARY_REQUESTED'
  | 'MATCH_COMPLETED'
  | 'MATCH_STARTED'
  | 'WICKET_NOTIFICATION_REQUESTED';

export interface EnginePlayer {
  id: string;
  teamId: string;
  name: string;
  shortName: string;
  role: EnginePlayerRole;
  bowlingStyle: string;
  battingPosition: number;
  isCaptain: boolean;
  isWicketKeeper: boolean;
}

export interface EngineTeamInfo {
  id: string;
  name: string;
  shortName: string;
}

export interface EngineOverState {
  overNumber: number;
  status: EngineOverStatus;
  bowlerId: string | null;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  totalDeliveries: number;
}

export interface EngineInningsState {
  inningsNumber: 1 | 2;
  battingTeamId: string;
  battingTeamName: string;
  bowlingTeamId: string;
  bowlingTeamName: string;
  status: EngineInningsStatus;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  totalDeliveries: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  target: number | null;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  nextBatterPosition: number;
  freeHitPending: boolean;
  dismissedPlayerIds: string[];
  lastCompletedOverBowlerId: string | null;
  bowlerOversCompleted: Record<string, number>;
}

export interface MatchState {
  matchId: string;
  cycleNumber: number;
  oversPerInnings: number;
  ballsPerOver: number;
  maxOversPerBowler: number;
  teamA: EngineTeamInfo;
  teamB: EngineTeamInfo;
  battingXI: EnginePlayer[];
  bowlingXI: EnginePlayer[];
  innings: EngineInningsState;
  currentOver: EngineOverState;
  firstInningsRuns: number | null;
}

export interface MatchResultSummary {
  winnerTeamId: string | null;
  resultType: EngineMatchResultType;
  resultDescription: string;
}

export interface DeliveryResult {
  ball: CommittedBallData;
  previousInnings: EngineInningsState;
  nextInnings: EngineInningsState;
  nextOver: EngineOverState;
  overCompleted: boolean;
  overAbandoned: boolean;
  actualBucket: PredictionBucket | null;
  inningsCompleted: boolean;
  matchCompleted: boolean;
  matchResult: MatchResultSummary | null;
  nextBowlerId: string | null;
  events: EngineDomainEvent[];
}
