import type { CommentaryFacts, DeliveryOutcomeCategory } from './commentary.types.js';

export interface CommentaryFactsSourceInput {
  id: string;
  matchId: string;
  seq: number | bigint;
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
  completedRunningRuns?: number;
  shotType: string | null;
  shotDirection: string | null;
  boundaryType: string | null;
  inningsRunsAfter: number;
  inningsWicketsAfter: number;
  inningsLegalBallsAfter: number;
}

/**
 * Classifies a committed delivery strictly from its stored run components and flags,
 * never from `totalRuns` alone (so running 4 vs boundary FOUR, or 5 wides vs NB+4 stay distinct).
 */
export function classifyDeliveryOutcome(
  input: Pick<
    CommentaryFactsSourceInput,
    | 'runsOffBat'
    | 'wideRuns'
    | 'noBallRuns'
    | 'byeRuns'
    | 'legByeRuns'
    | 'totalRuns'
    | 'isWicket'
    | 'wicketType'
    | 'isFreeHit'
    | 'boundaryType'
  >,
): DeliveryOutcomeCategory[] {
  const categories: DeliveryOutcomeCategory[] = [];

  if (input.isFreeHit) {
    categories.push('FREE_HIT');
  }

  if (input.wideRuns > 0) categories.push('WIDE');
  if (input.noBallRuns > 0) categories.push('NO_BALL');
  if (input.byeRuns > 0) categories.push('BYE');
  if (input.legByeRuns > 0) categories.push('LEG_BYE');

  const normalizedBoundary =
    input.boundaryType === 'FOUR' || input.boundaryType === 'SIX' ? input.boundaryType : null;

  if (normalizedBoundary === 'SIX') {
    categories.push('SIX');
  } else if (normalizedBoundary === 'FOUR') {
    categories.push('FOUR');
  } else if (input.runsOffBat === 1) {
    categories.push('SINGLE');
  } else if (input.runsOffBat === 2) {
    categories.push('DOUBLE');
  } else if (input.runsOffBat === 3) {
    categories.push('TRIPLE');
  } else if (
    input.totalRuns === 0 &&
    !input.isWicket &&
    input.wideRuns === 0 &&
    input.noBallRuns === 0 &&
    input.byeRuns === 0 &&
    input.legByeRuns === 0
  ) {
    categories.push('DOT_BALL');
  }

  if (input.isWicket && input.wicketType) {
    categories.push(input.wicketType);
  }

  const nonFreeHitCount = categories.filter((c) => c !== 'FREE_HIT').length;
  if (nonFreeHitCount > 1) {
    categories.unshift('COMPOUND_DELIVERY');
  }

  return categories.length > 0 ? categories : ['DOT_BALL'];
}

function toSafeInt(val: number | bigint): number {
  if (typeof val === 'number') {
    return val;
  }
  if (val < 0n || val > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`Unsafe delivery sequence value: ${val.toString()}`);
  }
  return Number(val);
}

/**
 * Extracts ONLY immutable stored delivery fields for the target ball.
 * Historical deliveries retain their original striker, non-striker, bowler, and score snapshot.
 */
export function buildCommentaryFacts(input: CommentaryFactsSourceInput): CommentaryFacts {
  const boundaryType =
    input.boundaryType === 'FOUR' || input.boundaryType === 'SIX' ? input.boundaryType : null;
  const seq = toSafeInt(input.seq);

  return {
    ballId: input.id,
    matchId: input.matchId,
    seq,
    cycle: input.cycle,
    innings: input.innings,
    overNumber: input.overNumber,
    overLabel: input.overLabel,
    batsman: input.batsman,
    nonStriker: input.nonStriker,
    bowler: input.bowler,
    runsOffBat: input.runsOffBat,
    wideRuns: input.wideRuns,
    noBallRuns: input.noBallRuns,
    byeRuns: input.byeRuns,
    legByeRuns: input.legByeRuns,
    totalRuns: input.totalRuns,
    isLegal: input.isLegal,
    isWicket: input.isWicket,
    wicketType: input.wicketType,
    dismissedPlayer: input.dismissedPlayer ?? null,
    fielder: input.fielder ?? null,
    creditedToBowler: input.creditedToBowler,
    isFreeHit: input.isFreeHit,
    completedRunningRuns: input.completedRunningRuns ?? input.runsOffBat,
    shotType: input.shotType?.trim() ? input.shotType.trim() : null,
    shotDirection: input.shotDirection?.trim() ? input.shotDirection.trim() : null,
    boundaryType,
    inningsRunsAfter: input.inningsRunsAfter,
    inningsWicketsAfter: input.inningsWicketsAfter,
    inningsLegalBallsAfter: input.inningsLegalBallsAfter,
    classifications: classifyDeliveryOutcome({
      runsOffBat: input.runsOffBat,
      wideRuns: input.wideRuns,
      noBallRuns: input.noBallRuns,
      byeRuns: input.byeRuns,
      legByeRuns: input.legByeRuns,
      totalRuns: input.totalRuns,
      isWicket: input.isWicket,
      wicketType: input.wicketType,
      isFreeHit: input.isFreeHit,
      boundaryType,
    }),
  };
}
