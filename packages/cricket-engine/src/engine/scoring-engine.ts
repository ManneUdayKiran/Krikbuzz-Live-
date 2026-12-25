import { MAX_WICKETS_PER_INNINGS } from '../constants/cricket.constants.js';
import type { DeliveryOutcome } from '../types/delivery.types.js';
import type { DeliveryResult, EngineDomainEvent, MatchState } from '../types/match-state.types.js';
import { getMatchPhase } from '../utils/overs.js';
import { selectNextBowler } from './bowler-selection.js';
import { shouldCompleteInnings } from './innings-manager.js';
import { evaluateMatchResult } from './match-manager.js';
import { updateOverState } from './over-manager.js';
import { rotateStrike } from './strike-manager.js';
import { resolveWicket, validateDismissalForDelivery } from './wicket-manager.js';

export function validateDeliveryOutcome(state: MatchState, outcome: DeliveryOutcome): void {
  const { innings, currentOver, oversPerInnings, ballsPerOver } = state;
  const maxLegalBalls = oversPerInnings * ballsPerOver;

  if (innings.status !== 'LIVE') {
    throw new Error(`Cannot apply delivery when innings status is ${innings.status}`);
  }
  if (innings.wickets >= MAX_WICKETS_PER_INNINGS || innings.legalBalls >= maxLegalBalls) {
    throw new Error('Cannot apply delivery to a completed innings');
  }
  if (
    innings.inningsNumber === 2 &&
    innings.target !== null &&
    innings.totalRuns >= innings.target
  ) {
    throw new Error('Cannot apply delivery after target has already been reached');
  }
  if (!innings.strikerId || !innings.nonStrikerId || !innings.currentBowlerId) {
    throw new Error('Active striker, non-striker, and bowler must be set before applying delivery');
  }
  if (innings.strikerId === innings.nonStrikerId) {
    throw new Error('Striker and non-striker must be distinct players');
  }
  if (currentOver.status === 'COMPLETED' || currentOver.status === 'ABANDONED') {
    throw new Error(`Cannot apply delivery to ${currentOver.status} over`);
  }
  if (currentOver.legalBalls >= ballsPerOver) {
    throw new Error('Cannot apply delivery to an over that already has 6 legal balls');
  }

  const components = [
    outcome.runsOffBat,
    outcome.wideRuns,
    outcome.noBallRuns,
    outcome.byeRuns,
    outcome.legByeRuns,
    outcome.completedRunningRuns,
  ];
  for (const val of components) {
    if (!Number.isInteger(val) || val < 0) {
      throw new Error('All delivery run components must be non-negative integers');
    }
  }

  if (outcome.wideRuns > 0 && outcome.noBallRuns > 0) {
    throw new Error('Wide and no-ball runs cannot both be positive');
  }
  if (outcome.wideRuns > 0 && outcome.runsOffBat > 0) {
    throw new Error('Wide delivery cannot have runs off the bat');
  }
  if (outcome.byeRuns > 0 && outcome.legByeRuns > 0) {
    throw new Error('Byes and leg-byes cannot both be positive');
  }
  if (outcome.runsOffBat > 0 && (outcome.byeRuns > 0 || outcome.legByeRuns > 0)) {
    throw new Error('Runs off the bat cannot coexist with byes or leg-byes');
  }

  const isIllegal = outcome.wideRuns > 0 || outcome.noBallRuns > 0;
  if (outcome.isLegal === isIllegal) {
    throw new Error('Delivery legality flag conflicts with wide/no-ball extras');
  }

  validateDismissalForDelivery(outcome, innings.freeHitPending);
}

/**
 * Pure deterministic cricket scoring transition.
 * Executes no database queries, no network/LLM calls, and mutates no external state.
 */
export function applyDelivery(
  previousState: MatchState,
  delivery: DeliveryOutcome,
): DeliveryResult {
  validateDeliveryOutcome(previousState, delivery);

  const {
    innings,
    currentOver,
    oversPerInnings,
    ballsPerOver,
    maxOversPerBowler,
    battingXI,
    bowlingXI,
  } = previousState;
  const maxLegalBalls = oversPerInnings * ballsPerOver;

  const strikerId = innings.strikerId!;
  const nonStrikerId = innings.nonStrikerId!;
  const bowlerId = currentOver.bowlerId ?? innings.currentBowlerId!;

  const totalRuns =
    delivery.runsOffBat +
    delivery.wideRuns +
    delivery.noBallRuns +
    delivery.byeRuns +
    delivery.legByeRuns;

  const matchPhase = getMatchPhase(innings.legalBalls, oversPerInnings, ballsPerOver);
  const isFreeHit = innings.freeHitPending;

  const nextTotalRuns = innings.totalRuns + totalRuns;
  const nextLegalBalls = innings.legalBalls + (delivery.isLegal ? 1 : 0);
  const nextTotalDeliveries = innings.totalDeliveries + 1;
  const nextWickets = innings.wickets + (delivery.isWicket ? 1 : 0);

  const inningsEnded = shouldCompleteInnings({
    inningsNumber: innings.inningsNumber,
    totalRuns: nextTotalRuns,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    target: innings.target,
    maxLegalBalls,
  });

  const overResult = updateOverState({
    previousOver: currentOver,
    bowlerId,
    totalRuns,
    isLegal: delivery.isLegal,
    isWicket: delivery.isWicket,
    inningsEnded,
    ballsPerOver,
  });

  const nextBowlerOversCompleted = { ...innings.bowlerOversCompleted };
  if (overResult.overCompleted) {
    nextBowlerOversCompleted[bowlerId] = (nextBowlerOversCompleted[bowlerId] ?? 0) + 1;
  }

  let nextStrikerId: string | null = strikerId;
  let nextNonStrikerId: string | null = nonStrikerId;
  let nextBatterPosition = innings.nextBatterPosition;
  let nextDismissedIds = [...innings.dismissedPlayerIds];
  let dismissedPlayerId: string | null = null;

  if (delivery.isWicket) {
    const wicketResult = resolveWicket({
      outcome: delivery,
      strikerId,
      nonStrikerId,
      currentWickets: innings.wickets,
      nextBatterPosition: innings.nextBatterPosition,
      dismissedPlayerIds: innings.dismissedPlayerIds,
      battingXI,
      overCompleted: overResult.overCompleted && !inningsEnded,
    });
    dismissedPlayerId = wicketResult.dismissedPlayerId;
    nextStrikerId = wicketResult.nextStrikerId;
    nextNonStrikerId = wicketResult.nextNonStrikerId;
    nextBatterPosition = wicketResult.nextBatterPosition;
    nextDismissedIds = wicketResult.nextDismissedPlayerIds;
  } else {
    const rotated = rotateStrike(
      strikerId,
      nonStrikerId,
      delivery.completedRunningRuns,
      overResult.overCompleted && !inningsEnded,
    );
    nextStrikerId = rotated.strikerId;
    nextNonStrikerId = rotated.nonStrikerId;
  }

  let nextBowlerId: string | null = bowlerId;
  if (inningsEnded) {
    nextStrikerId = null;
    nextNonStrikerId = null;
    nextBowlerId = null;
  } else if (overResult.overCompleted) {
    const nextOverPhase = getMatchPhase(nextLegalBalls, oversPerInnings, ballsPerOver);
    nextBowlerId = selectNextBowler({
      bowlingXI,
      bowlerOversCompleted: nextBowlerOversCompleted,
      lastOverBowlerId: bowlerId,
      nextOverNumber: currentOver.overNumber + 1,
      oversPerInnings,
      maxOversPerBowler,
      phase: nextOverPhase,
    });
  }

  // Free hit is created by no-ball, persists on wide/no-ball, consumed on legal delivery, cleared on innings end.
  let nextFreeHitPending = innings.freeHitPending;
  if (inningsEnded) {
    nextFreeHitPending = false;
  } else if (delivery.extraType === 'NO_BALL') {
    nextFreeHitPending = true;
  } else if (delivery.isLegal) {
    nextFreeHitPending = false;
  }

  const nextInnings = {
    ...innings,
    status: inningsEnded ? ('COMPLETED' as const) : ('LIVE' as const),
    totalRuns: nextTotalRuns,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    totalDeliveries: nextTotalDeliveries,
    wides: innings.wides + delivery.wideRuns,
    noBalls: innings.noBalls + delivery.noBallRuns,
    byes: innings.byes + delivery.byeRuns,
    legByes: innings.legByes + delivery.legByeRuns,
    strikerId: nextStrikerId,
    nonStrikerId: nextNonStrikerId,
    currentBowlerId: nextBowlerId,
    nextBatterPosition,
    freeHitPending: nextFreeHitPending,
    dismissedPlayerIds: nextDismissedIds,
    lastCompletedOverBowlerId: overResult.overCompleted
      ? bowlerId
      : innings.lastCompletedOverBowlerId,
    bowlerOversCompleted: nextBowlerOversCompleted,
  };

  const matchCompleted = inningsEnded && innings.inningsNumber === 2;
  let matchResult = null;
  if (matchCompleted) {
    const firstBattingTeam =
      innings.bowlingTeamId === previousState.teamA.id ? previousState.teamA : previousState.teamB;
    const secondBattingTeam =
      innings.battingTeamId === previousState.teamA.id ? previousState.teamA : previousState.teamB;
    const firstInningsRuns =
      previousState.firstInningsRuns ?? Math.max(0, (innings.target ?? 1) - 1);

    matchResult = evaluateMatchResult({
      firstBattingTeam,
      secondBattingTeam,
      firstInningsRuns,
      secondInningsRuns: nextTotalRuns,
      secondInningsWickets: nextWickets,
    });
  }

  const events: EngineDomainEvent[] = ['BALL_CREATED', 'COMMENTARY_REQUESTED'];
  if (delivery.isWicket) {
    events.push('WICKET_NOTIFICATION_REQUESTED');
  }
  if (overResult.overCompleted) {
    events.push('OVER_COMPLETED', 'PREDICTION_SCORING_REQUESTED');
  } else if (overResult.overAbandoned) {
    events.push('OVER_ABANDONED');
  }
  if (inningsEnded) {
    events.push('INNINGS_COMPLETED', 'SUMMARY_REQUESTED');
  }
  if (matchCompleted) {
    events.push('MATCH_COMPLETED', 'MATCH_STARTED');
  }

  return {
    ball: {
      deliveryNumber: overResult.nextOver.totalDeliveries,
      legalBallNumber: delivery.isLegal ? overResult.nextOver.legalBalls : null,
      strikerId,
      nonStrikerId,
      bowlerId,
      dismissedPlayerId,
      fielderId: delivery.isWicket ? (delivery.fielderId ?? null) : null,
      extraType: delivery.extraType,
      runsOffBat: delivery.runsOffBat,
      wideRuns: delivery.wideRuns,
      noBallRuns: delivery.noBallRuns,
      byeRuns: delivery.byeRuns,
      legByeRuns: delivery.legByeRuns,
      totalRuns,
      isLegal: delivery.isLegal,
      isFreeHit,
      completedRunningRuns: delivery.completedRunningRuns,
      boundaryType: delivery.boundaryType,
      matchPhase,
      isWicket: delivery.isWicket,
      wicketType: delivery.wicketType,
      creditedToBowler: delivery.creditedToBowler,
      inningsRunsAfter: nextTotalRuns,
      inningsWicketsAfter: nextWickets,
      inningsLegalBallsAfter: nextLegalBalls,
      strikerAfterId: nextStrikerId,
      nonStrikerAfterId: nextNonStrikerId,
      bowlerAfterId: nextBowlerId,
      shotType: delivery.shotType,
      shotDirection: delivery.shotDirection,
    },
    previousInnings: innings,
    nextInnings,
    nextOver: overResult.nextOver,
    overCompleted: overResult.overCompleted,
    overAbandoned: overResult.overAbandoned,
    actualBucket: overResult.actualBucket,
    inningsCompleted: inningsEnded,
    matchCompleted,
    matchResult,
    nextBowlerId,
    events,
  };
}
