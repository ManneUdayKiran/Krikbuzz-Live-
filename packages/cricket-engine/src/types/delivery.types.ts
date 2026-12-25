export type MatchPhase = 'POWERPLAY' | 'MIDDLE' | 'DEATH';
export type BoundaryType = 'FOUR' | 'SIX';
export type EngineExtraType = 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE';
export type EngineWicketType = 'BOWLED' | 'CAUGHT' | 'LBW' | 'RUN_OUT' | 'STUMPED' | 'HIT_WICKET';
export type RunOutEnd = 'striker' | 'nonStriker';

export interface DeliveryOutcome {
  extraType: EngineExtraType;
  runsOffBat: number;
  wideRuns: number;
  noBallRuns: number;
  byeRuns: number;
  legByeRuns: number;
  completedRunningRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: EngineWicketType | null;
  dismissedEnd?: RunOutEnd | null;
  fielderId?: string | null;
  creditedToBowler: boolean;
  boundaryType: BoundaryType | null;
  shotType: string | null;
  shotDirection: string | null;
}

export interface CommittedBallData {
  deliveryNumber: number;
  legalBallNumber: number | null;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  dismissedPlayerId: string | null;
  fielderId: string | null;
  extraType: EngineExtraType;
  runsOffBat: number;
  wideRuns: number;
  noBallRuns: number;
  byeRuns: number;
  legByeRuns: number;
  totalRuns: number;
  isLegal: boolean;
  isFreeHit: boolean;
  completedRunningRuns: number;
  boundaryType: BoundaryType | null;
  matchPhase: MatchPhase;
  isWicket: boolean;
  wicketType: EngineWicketType | null;
  creditedToBowler: boolean;
  inningsRunsAfter: number;
  inningsWicketsAfter: number;
  inningsLegalBallsAfter: number;
  strikerAfterId: string | null;
  nonStrikerAfterId: string | null;
  bowlerAfterId: string | null;
  shotType: string | null;
  shotDirection: string | null;
}
