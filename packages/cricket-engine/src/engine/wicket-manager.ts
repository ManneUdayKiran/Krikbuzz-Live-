import { MAX_WICKETS_PER_INNINGS } from '../constants/cricket.constants.js';
import type { DeliveryOutcome, EngineWicketType } from '../types/delivery.types.js';
import type { EnginePlayer } from '../types/match-state.types.js';
import { rotateStrike } from './strike-manager.js';

const CONVENTIONAL_DISMISSALS = new Set<EngineWicketType>([
  'BOWLED',
  'CAUGHT',
  'LBW',
  'STUMPED',
  'HIT_WICKET',
]);

export function validateDismissalForDelivery(outcome: DeliveryOutcome, isFreeHit: boolean): void {
  if (!outcome.isWicket) {
    if (outcome.wicketType !== null || outcome.dismissedEnd || outcome.creditedToBowler) {
      throw new Error('Non-wicket delivery must not specify dismissal fields');
    }
    return;
  }

  if (!outcome.wicketType) {
    throw new Error('Wicket delivery must specify wicketType');
  }

  if (isFreeHit && CONVENTIONAL_DISMISSALS.has(outcome.wicketType)) {
    throw new Error(`Dismissal ${outcome.wicketType} is not allowed on a free hit`);
  }

  if (outcome.extraType === 'NO_BALL' && CONVENTIONAL_DISMISSALS.has(outcome.wicketType)) {
    throw new Error(`Dismissal ${outcome.wicketType} is not allowed on a no-ball`);
  }

  if (
    outcome.extraType === 'WIDE' &&
    outcome.wicketType !== 'STUMPED' &&
    outcome.wicketType !== 'RUN_OUT'
  ) {
    throw new Error(`Dismissal ${outcome.wicketType} is not allowed on a wide`);
  }

  if (outcome.wicketType === 'RUN_OUT' && outcome.creditedToBowler) {
    throw new Error('Run-out dismissals must not be credited to the bowler');
  }
}

export interface ResolveWicketParams {
  outcome: DeliveryOutcome;
  strikerId: string;
  nonStrikerId: string;
  currentWickets: number;
  nextBatterPosition: number;
  dismissedPlayerIds: string[];
  battingXI: EnginePlayer[];
  overCompleted: boolean;
}

export interface ResolveWicketResult {
  dismissedPlayerId: string;
  nextWickets: number;
  nextStrikerId: string | null;
  nextNonStrikerId: string | null;
  nextBatterPosition: number;
  nextDismissedPlayerIds: string[];
}

export function resolveWicket(params: ResolveWicketParams): ResolveWicketResult {
  const {
    outcome,
    strikerId,
    nonStrikerId,
    currentWickets,
    nextBatterPosition,
    dismissedPlayerIds,
    battingXI,
    overCompleted,
  } = params;

  const nextWickets = currentWickets + 1;
  if (nextWickets > MAX_WICKETS_PER_INNINGS) {
    throw new Error('Cannot record more than 10 wickets in an innings');
  }

  let dismissedPlayerId: string;
  let survivingStrikerId: string | null;
  let survivingNonStrikerId: string | null;

  if (outcome.wicketType === 'RUN_OUT') {
    const end = outcome.dismissedEnd ?? 'striker';
    dismissedPlayerId = end === 'nonStriker' ? nonStrikerId : strikerId;

    // Apply completed running runs first, then vacate the dismissed batter's end.
    const afterRuns = rotateStrike(strikerId, nonStrikerId, outcome.completedRunningRuns, false);
    if (afterRuns.strikerId === dismissedPlayerId) {
      survivingStrikerId = null;
      survivingNonStrikerId = afterRuns.nonStrikerId;
    } else {
      survivingStrikerId = afterRuns.strikerId;
      survivingNonStrikerId = null;
    }
  } else {
    // Modern Laws: on CAUGHT (and BOWLED/LBW/STUMPED/HIT_WICKET), surviving batter stays at original end.
    dismissedPlayerId = strikerId;
    survivingStrikerId = null;
    survivingNonStrikerId = nonStrikerId;
  }

  if (dismissedPlayerIds.includes(dismissedPlayerId)) {
    throw new Error(`Player ${dismissedPlayerId} is already dismissed`);
  }

  const nextDismissedPlayerIds = [...dismissedPlayerIds, dismissedPlayerId];

  if (nextWickets === MAX_WICKETS_PER_INNINGS) {
    return {
      dismissedPlayerId,
      nextWickets,
      nextStrikerId: null,
      nextNonStrikerId: null,
      nextBatterPosition,
      nextDismissedPlayerIds,
    };
  }

  const orderedXI = [...battingXI].sort((a, b) => a.battingPosition - b.battingPosition);
  const incomingBatter = orderedXI.find(
    (p) =>
      p.battingPosition >= nextBatterPosition &&
      p.id !== dismissedPlayerId &&
      p.id !== survivingStrikerId &&
      p.id !== survivingNonStrikerId &&
      !nextDismissedPlayerIds.includes(p.id),
  );

  if (!incomingBatter) {
    throw new Error('No eligible incoming batter available in playing XI');
  }

  const filledStriker = survivingStrikerId ?? incomingBatter.id;
  const filledNonStriker = survivingNonStrikerId ?? incomingBatter.id;

  const finalEnds = overCompleted
    ? { strikerId: filledNonStriker, nonStrikerId: filledStriker }
    : { strikerId: filledStriker, nonStrikerId: filledNonStriker };

  return {
    dismissedPlayerId,
    nextWickets,
    nextStrikerId: finalEnds.strikerId,
    nextNonStrikerId: finalEnds.nonStrikerId,
    nextBatterPosition: incomingBatter.battingPosition + 1,
    nextDismissedPlayerIds,
  };
}
