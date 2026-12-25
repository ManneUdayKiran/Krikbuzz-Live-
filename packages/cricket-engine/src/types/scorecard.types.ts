import type { BoundaryType, EngineExtraType, EngineWicketType } from './delivery.types.js';

export interface BallHistoryRecord {
  seq: number;
  overNumber: number;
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
  boundaryType: BoundaryType | null;
  isWicket: boolean;
  wicketType: EngineWicketType | null;
  creditedToBowler: boolean;
  inningsRunsAfter: number;
  inningsWicketsAfter: number;
  inningsLegalBallsAfter: number;
}

export interface BatterStatLine {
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
  dismissalType: EngineWicketType | null;
  dismissalDescription: string | null;
}

export interface BowlerStatLine {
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

export interface PartnershipSummary {
  batter1Id: string;
  batter1Name: string;
  batter1Runs: number;
  batter2Id: string;
  batter2Name: string;
  batter2Runs: number;
  runs: number;
  legalBalls: number;
  extras: number;
  startSeq: number | null;
  endSeq: number | null;
}

export interface FallOfWicketEntry {
  wicketNumber: number;
  score: number;
  overs: string;
  seq: number;
  dismissedPlayerId: string;
  dismissedPlayerName: string;
  wicketType: EngineWicketType;
}

export interface ExtrasBreakdown {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  total: number;
}

export interface InningsScorecard {
  inningsNumber: 1 | 2;
  team: string;
  teamShortName: string;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  extras: ExtrasBreakdown;
  batting: BatterStatLine[];
  bowling: BowlerStatLine[];
  partnership: PartnershipSummary | null;
  fallOfWickets: FallOfWicketEntry[];
}
