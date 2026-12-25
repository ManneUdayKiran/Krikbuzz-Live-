export type DeliveryOutcomeCategory =
  | 'DOT_BALL'
  | 'SINGLE'
  | 'DOUBLE'
  | 'TRIPLE'
  | 'FOUR'
  | 'SIX'
  | 'WIDE'
  | 'NO_BALL'
  | 'BYE'
  | 'LEG_BYE'
  | 'BOWLED'
  | 'CAUGHT'
  | 'LBW'
  | 'RUN_OUT'
  | 'STUMPED'
  | 'HIT_WICKET'
  | 'FREE_HIT'
  | 'COMPOUND_DELIVERY';

export type CommentaryStyle =
  'concise' | 'energetic' | 'traditional' | 'calm' | 'boundary_emphasis' | 'wicket_emphasis';

export interface CommentaryFacts {
  ballId: string;
  matchId: string;
  seq: number;
  cycle: number;
  innings: number;
  overNumber: number;
  overLabel: string;
  batsman: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  wideRuns: number;
  noBallRuns: number;
  byeRuns: number;
  legByeRuns: number;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: 'BOWLED' | 'CAUGHT' | 'LBW' | 'RUN_OUT' | 'STUMPED' | 'HIT_WICKET' | null;
  dismissedPlayer: string | null;
  fielder: string | null;
  creditedToBowler: boolean;
  isFreeHit: boolean;
  completedRunningRuns: number;
  shotType: string | null;
  shotDirection: string | null;
  boundaryType: 'FOUR' | 'SIX' | null;
  inningsRunsAfter: number;
  inningsWicketsAfter: number;
  inningsLegalBallsAfter: number;
  classifications: DeliveryOutcomeCategory[];
}

export interface CommentaryGenerationSuccess {
  ok: true;
  commentary: string;
  source: 'ai';
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  validationRetries: number;
}
