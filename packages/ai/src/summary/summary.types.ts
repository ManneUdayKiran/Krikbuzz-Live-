export type SummaryHighlightCategory =
  | 'TOP_SCORER'
  | 'LEADING_WICKET_TAKER'
  | 'HIGHEST_SCORING_OVER'
  | 'HIGHEST_PARTNERSHIP'
  | 'POWERPLAY_PERFORMANCE'
  | 'SUCCESSFUL_CHASE'
  | 'MATCH_RESULT'
  | 'BOUNDARY_CONTRIBUTION'
  | 'EXTRAS_SUMMARY'
  | 'FINAL_SCORE'
  | 'INNINGS_COMPLETION'
  | 'LEGAL_DELIVERIES';

export interface SummaryHighlightCandidate {
  candidateId: SummaryHighlightCategory;
  category: 'BATTING' | 'BOWLING' | 'OVER' | 'PARTNERSHIP' | 'TEAM_MILESTONE' | 'MATCH_RESULT';
  priority: number;
  defaultText: string;
  allowedNumbers: number[];
  allowedEntities: string[];
  verifiedFacts: Record<string, unknown>;
}

export interface InningsSummaryFacts {
  matchId: string;
  cycleId: string;
  cycleNumber: number;
  inningsId: string;
  inningsNumber: 1 | 2;
  battingTeamName: string;
  battingTeamShortName: string;
  bowlingTeamName: string;
  bowlingTeamShortName: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  oversPerInnings: number;
  ballsPerOver: number;
  runRate: number;
  target: number | null;
  extras: number;
  fours: number;
  sixes: number;
  sourceSeq: number | null;
  completionReason: 'OVERS_COMPLETED' | 'ALL_OUT' | 'TARGET_CHASED' | 'COMPLETED';
  matchResultType: string | null;
  matchResultDescription: string | null;
  topScorers: Array<{
    name: string;
    runs: number;
    ballsFaced: number;
    fours: number;
    sixes: number;
  }>;
  leadingBowlers: Array<{
    name: string;
    overs: string;
    wickets: number;
    runsConceded: number;
    economy: number;
  }>;
  highestCompletedOvers: Array<{
    overNumber: number;
    runs: number;
    wickets: number;
  }>;
  highestPartnership: {
    batter1Name: string;
    batter2Name: string;
    runs: number;
    legalBalls: number;
  } | null;
  powerplay: {
    runs: number;
    wickets: number;
    overs: string;
    completedOvers: number;
  } | null;
  allPlayerNames: string[];
}

export interface SummaryGenerationSuccess {
  ok: true;
  summary: string;
  highlights: [string, string, string];
  candidateIds: [string, string, string];
  source: 'ai';
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
}
