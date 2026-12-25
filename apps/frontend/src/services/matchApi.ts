import type { BallEvent, CommentaryRangeResponse } from '@krikbuzz/shared';
import { apiClient } from './apiClient';

export interface MatchTeamSummary {
  id: string;
  name: string;
  shortName: string;
  primaryColor?: string;
  secondaryColor?: string;
}

export interface LiveBatterSummary {
  playerId: string;
  name: string;
  shortName: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isStriker?: boolean;
}

export interface LiveBowlerSummary {
  playerId: string;
  name: string;
  shortName: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface FirstInningsSummary {
  teamId: string;
  teamName: string;
  teamShortName: string;
  primaryColor: string;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
}

export interface MatchSnapshotResponse {
  id: string;
  title: string;
  format: string;
  isDemo?: boolean;
  oversPerInnings?: number;
  ballsPerOver?: number;
  status: 'scheduled' | 'live' | 'completed';
  cycle: number | null;
  innings: number | null;
  currentSeq: number;
  teamA?: MatchTeamSummary;
  teamB?: MatchTeamSummary;
  battingTeam: MatchTeamSummary | null;
  bowlingTeam: MatchTeamSummary | null;
  firstInningsSummary?: FirstInningsSummary | null;
  score: {
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: number;
  };
  target: number | null;
  remainingRuns: number | null;
  remainingBalls: number | null;
  requiredRunRate: number | null;
  matchPhase: 'POWERPLAY' | 'MIDDLE' | 'DEATH';
  striker: { id: string; name: string; shortName: string } | null;
  nonStriker: { id: string; name: string; shortName: string } | null;
  bowler: { id: string; name: string; shortName: string } | null;
  strikerStats?: LiveBatterSummary | null;
  nonStrikerStats?: LiveBatterSummary | null;
  bowlerStats?: LiveBowlerSummary | null;
  partnership: {
    batter1Id?: string;
    batter1Name?: string;
    batter1Runs?: number;
    batter2Id?: string;
    batter2Name?: string;
    batter2Runs?: number;
    runs: number;
    legalBalls?: number;
    balls?: number;
    extras?: number;
  } | null;
  freeHitPending: boolean;
  currentOver: {
    id: string;
    overNumber: number;
    status: string;
    runs: number;
    wickets: number;
    legalBalls: number;
    totalDeliveries: number;
  } | null;
  currentOverDeliveries?: BallEvent[];
  recentBalls: BallEvent[];
  latestCompletedCycle: {
    cycleNumber: number;
    resultType: string | null;
    resultDescription: string | null;
    winnerTeamId: string | null;
  } | null;
}

export interface ScorecardBatterLine {
  playerId: string;
  name: string;
  shortName: string;
  battingPosition: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isDismissed: boolean;
  isStriker: boolean;
  isNonStriker: boolean;
  dismissalType: string | null;
  dismissalDescription: string | null;
}

export interface ScorecardBowlerLine {
  playerId: string;
  name: string;
  shortName: string;
  overs: string;
  legalBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  dotBalls: number;
}

export interface ScorecardInnings {
  inningsNumber: 1 | 2;
  status?: string;
  target?: number | null;
  team: string;
  teamShortName: string;
  primaryColor?: string;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    total: number;
  };
  batting: ScorecardBatterLine[];
  bowling: ScorecardBowlerLine[];
  didNotBat?: Array<{
    playerId: string;
    name: string;
    shortName: string;
    battingPosition: number;
  }>;
  partnership: {
    batter1Id: string;
    batter1Name: string;
    batter1Runs: number;
    batter2Id: string;
    batter2Name: string;
    batter2Runs: number;
    runs: number;
    legalBalls: number;
    extras: number;
  } | null;
  fallOfWickets: Array<{
    wicketNumber: number;
    score: number;
    overs: string;
    seq: number;
    dismissedPlayerId: string;
    dismissedPlayerName: string;
    wicketType: string;
  }>;
}

export interface MatchScorecardResponse {
  matchId: string;
  cycle: number;
  currentSeq: number;
  result: {
    type: string | null;
    description: string | null;
    winnerTeamId: string | null;
  } | null;
  innings: ScorecardInnings[];
}

export interface MatchOverBallSummary {
  seq: number;
  runs: number;
  runsOffBat: number;
  wideRuns: number;
  noBallRuns: number;
  byeRuns: number;
  legByeRuns: number;
  extraType: string;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  boundaryType: string | null;
  deliveryNumber: number;
  legalBallNumber: number | null;
  completedRunningRuns: number;
}

export interface MatchOverSummary {
  id: string;
  overNumber: number;
  status: 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
  bowler: { id: string; name: string; shortName: string } | null;
  runs: number;
  wickets: number;
  legalDeliveries: number;
  physicalDeliveries: number;
  actualBucket: string | null;
  balls?: MatchOverBallSummary[];
}

export interface MatchOversResponse {
  matchId: string;
  cycle: number;
  innings: number;
  overs: MatchOverSummary[];
}

export type CommentaryFilterType = 'all' | 'boundaries' | 'wickets' | 'fours' | 'sixes' | 'extras';

export interface MatchCommentaryHistoryResponse {
  matchId: string;
  filter: CommentaryFilterType;
  balls: BallEvent[];
  nextBefore: number | null;
  hasMore: boolean;
}

export interface MatchAnalyticsInnings {
  inningsNumber: number;
  status: string;
  teamId: string;
  teamName: string;
  teamShortName: string;
  primaryColor: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    total: number;
  };
  manhattan: Array<{
    overNumber: number;
    status: string;
    runs: number;
    wickets: number;
    cumulativeRuns: number;
    cumulativeWickets: number;
    bowlerName: string | null;
    bowlerShortName: string | null;
    legalBalls: number;
  }>;
  worm: Array<{
    overNumber: number;
    label: string;
    runs: number;
    wickets: number;
    isPartial: boolean;
  }>;
  scoringDistribution: Array<{
    key: string;
    label: string;
    balls: number;
    runs: number;
  }>;
}

export interface MatchAnalyticsResponse {
  matchId: string;
  cycle: number;
  oversPerInnings: number;
  innings: MatchAnalyticsInnings[];
}

export interface MatchRosterPlayer {
  playerId: string;
  name: string;
  shortName: string;
  role: string;
  battingStyle: string;
  bowlingStyle: string;
  battingPosition: number;
  isCaptain: boolean;
  isWicketKeeper: boolean;
  isCurrentStriker: boolean;
  isCurrentNonStriker: boolean;
  isCurrentBowler: boolean;
}

export interface MatchInfoResponse {
  id: string;
  title: string;
  format: string;
  isDemo: boolean;
  status: 'scheduled' | 'live' | 'completed';
  oversPerInnings: number;
  ballsPerOver: number;
  currentCycleNumber: number | null;
  firstBattingTeamId: string | null;
  tossWinnerTeamId: string | null;
  teamA: MatchTeamSummary & { players: MatchRosterPlayer[] };
  teamB: MatchTeamSummary & { players: MatchRosterPlayer[] };
  recentCycles: Array<{
    cycleNumber: number;
    status: string;
    resultType: string | null;
    resultDescription: string | null;
    winnerTeamId: string | null;
    startedAt: string | null;
    endedAt: string | null;
  }>;
}

export async function fetchMatchSnapshot(matchId: string): Promise<MatchSnapshotResponse> {
  const response = await apiClient.get<MatchSnapshotResponse>(
    `/matches/${encodeURIComponent(matchId)}`,
  );
  return response.data;
}

export async function fetchMatchBallsSince(
  matchId: string,
  since: number,
): Promise<{ balls: BallEvent[] }> {
  const response = await apiClient.get<{ balls: BallEvent[] }>(
    `/matches/${encodeURIComponent(matchId)}/balls`,
    { params: { since } },
  );
  return response.data;
}

export async function fetchMatchScorecard(
  matchId: string,
  cycle?: number,
): Promise<MatchScorecardResponse> {
  const response = await apiClient.get<MatchScorecardResponse>(
    `/matches/${encodeURIComponent(matchId)}/scorecard`,
    { params: cycle !== undefined ? { cycle } : undefined },
  );
  return response.data;
}

export async function fetchMatchOvers(
  matchId: string,
  cycle?: number,
  innings?: number,
): Promise<MatchOversResponse> {
  const params: Record<string, number> = {};
  if (cycle !== undefined) params['cycle'] = cycle;
  if (innings !== undefined) params['innings'] = innings;
  const response = await apiClient.get<MatchOversResponse>(
    `/matches/${encodeURIComponent(matchId)}/overs`,
    { params },
  );
  return response.data;
}

export async function fetchMatchCommentaryHistory(
  matchId: string,
  options: {
    before?: number;
    limit?: number;
    filter?: CommentaryFilterType;
    cycle?: number;
    innings?: number;
  } = {},
): Promise<MatchCommentaryHistoryResponse> {
  const params: Record<string, string | number> = {
    limit: options.limit ?? 30,
    filter: options.filter ?? 'all',
  };
  if (options.before !== undefined) params['before'] = options.before;
  if (options.cycle !== undefined) params['cycle'] = options.cycle;
  if (options.innings !== undefined) params['innings'] = options.innings;

  const response = await apiClient.get<MatchCommentaryHistoryResponse>(
    `/matches/${encodeURIComponent(matchId)}/history`,
    { params },
  );
  return response.data;
}

export async function fetchMatchAnalytics(
  matchId: string,
  cycle?: number,
): Promise<MatchAnalyticsResponse> {
  const response = await apiClient.get<MatchAnalyticsResponse>(
    `/matches/${encodeURIComponent(matchId)}/analytics`,
    { params: cycle !== undefined ? { cycle } : undefined },
  );
  return response.data;
}

export async function fetchMatchInfo(matchId: string, cycle?: number): Promise<MatchInfoResponse> {
  const response = await apiClient.get<MatchInfoResponse>(
    `/matches/${encodeURIComponent(matchId)}/info`,
    { params: cycle !== undefined ? { cycle } : undefined },
  );
  return response.data;
}

export async function fetchCommentaryRange(
  matchId: string,
  fromSeq: number,
  toSeq: number,
): Promise<CommentaryRangeResponse> {
  const response = await apiClient.get<CommentaryRangeResponse>(
    `/matches/${encodeURIComponent(matchId)}/commentary`,
    { params: { fromSeq, toSeq } },
  );
  return response.data;
}
