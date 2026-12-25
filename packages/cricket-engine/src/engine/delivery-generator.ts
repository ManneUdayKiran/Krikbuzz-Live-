import {
  PHASE_PROBABILITY_WEIGHTS,
  WICKET_TYPE_WEIGHTS,
  type DeliveryOutcomeCategory,
} from '../constants/probabilities.js';
import type { DeliveryOutcome, EngineWicketType, RunOutEnd } from '../types/delivery.types.js';
import type { MatchState } from '../types/match-state.types.js';
import { getMatchPhase } from '../utils/overs.js';
import { sampleWeighted, type RngFn } from '../utils/weighted-random.js';

function pickFrom<T>(items: readonly T[], rng: RngFn): T {
  const index = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[index]!;
}

function pickFielderId(state: MatchState, rng: RngFn, excludePlayerId?: string): string | null {
  const candidates = state.bowlingXI.filter((p) => p.id !== excludePlayerId);
  if (candidates.length === 0) {
    return state.bowlingXI[0]?.id ?? null;
  }
  return pickFrom(candidates, rng).id;
}

function pickWicketKeeperId(state: MatchState): string | null {
  return (
    state.bowlingXI.find((p) => p.isWicketKeeper || p.role === 'WICKET_KEEPER')?.id ??
    state.bowlingXI[0]?.id ??
    null
  );
}

function buildAdjustedPhaseWeights(state: MatchState) {
  const phase = getMatchPhase(state.innings.legalBalls, state.oversPerInnings, state.ballsPerOver);
  const weights = { ...PHASE_PROBABILITY_WEIGHTS[phase] };

  // Suppress wicket likelihood when 9 wickets are down in final overs or boost attacking chase when RRR is high
  if (state.innings.inningsNumber === 2 && state.innings.target !== null) {
    const remainingRuns = Math.max(0, state.innings.target - state.innings.totalRuns);
    const remainingBalls = Math.max(
      1,
      state.oversPerInnings * state.ballsPerOver - state.innings.legalBalls,
    );
    const requiredRunRate = (remainingRuns * state.ballsPerOver) / remainingBalls;
    if (requiredRunRate > 11) {
      weights.FOUR += 4;
      weights.SIX += 5;
      weights.DOT = Math.max(8, weights.DOT - 6);
      weights.WICKET += 2;
    }
  }

  // On a free hit, conventional wickets are disallowed; fold wicket weight into boundary/run outcomes.
  if (state.innings.freeHitPending) {
    weights.FOUR += Math.floor(weights.WICKET / 2);
    weights.SIX += Math.ceil(weights.WICKET / 2);
    weights.WICKET = 0;
  }

  return weights;
}

function generateWicketOutcome(state: MatchState, rng: RngFn): DeliveryOutcome {
  const wicketWeights = { ...WICKET_TYPE_WEIGHTS };
  const bowler = state.bowlingXI.find((p) => p.id === state.innings.currentBowlerId);
  const isSpin =
    bowler?.bowlingStyle === 'OFF_SPIN' ||
    bowler?.bowlingStyle === 'LEG_SPIN' ||
    bowler?.bowlingStyle === 'LEFT_ARM_ORTHODOX' ||
    bowler?.bowlingStyle === 'LEFT_ARM_WRIST_SPIN';

  if (!isSpin) {
    wicketWeights.STUMPED = 1;
  }

  const wicketType: EngineWicketType = state.innings.freeHitPending
    ? 'RUN_OUT'
    : sampleWeighted(wicketWeights, rng);

  let fielderId: string | null = null;
  if (wicketType === 'CAUGHT') {
    fielderId = pickFielderId(state, rng, state.innings.currentBowlerId ?? undefined);
  } else if (wicketType === 'STUMPED') {
    fielderId = pickWicketKeeperId(state);
  } else if (wicketType === 'RUN_OUT') {
    fielderId = pickFielderId(state, rng);
  }

  const dismissedEnd: RunOutEnd | null =
    wicketType === 'RUN_OUT' ? (rng() < 0.65 ? 'striker' : 'nonStriker') : null;

  return {
    extraType: 'NONE',
    runsOffBat: 0,
    wideRuns: 0,
    noBallRuns: 0,
    byeRuns: 0,
    legByeRuns: 0,
    completedRunningRuns: 0,
    isLegal: true,
    isWicket: true,
    wicketType,
    dismissedEnd,
    fielderId,
    creditedToBowler: wicketType !== 'RUN_OUT',
    boundaryType: null,
    shotType: wicketType === 'BOWLED' || wicketType === 'LBW' ? 'Miss' : 'Lofted drive',
    shotDirection:
      wicketType === 'CAUGHT'
        ? pickFrom(['Cover', 'Long-on', 'Deep mid-wicket', 'Fine leg'], rng)
        : null,
  };
}

export function generateDeliveryOutcome(
  state: MatchState,
  rng: RngFn = Math.random,
): DeliveryOutcome {
  const weights = buildAdjustedPhaseWeights(state);
  const category: DeliveryOutcomeCategory = sampleWeighted(weights, rng);

  switch (category) {
    case 'DOT':
      return {
        extraType: 'NONE',
        runsOffBat: 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: null,
        shotType: pickFrom(['Defensive shot', 'Leave', 'Miss'], rng),
        shotDirection: pickFrom(['Cover', 'Point', 'Straight down the ground'], rng),
      };
    case 'SINGLE':
      return {
        extraType: 'NONE',
        runsOffBat: 1,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 1,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: null,
        shotType: pickFrom(['Cover drive', 'Flick', 'Pull', 'Straight drive'], rng),
        shotDirection: pickFrom(['Mid-wicket', 'Long-on', 'Long-off', 'Third man', 'Cover'], rng),
      };
    case 'DOUBLE':
      return {
        extraType: 'NONE',
        runsOffBat: 2,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 2,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: null,
        shotType: pickFrom(['Cover drive', 'Pull', 'Sweep', 'Flick'], rng),
        shotDirection: pickFrom(['Deep mid-wicket', 'Extra cover', 'Fine leg', 'Long-on'], rng),
      };
    case 'TRIPLE':
      return {
        extraType: 'NONE',
        runsOffBat: 3,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 3,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: null,
        shotType: pickFrom(['Cover drive', 'Straight drive', 'Cut'], rng),
        shotDirection: pickFrom(['Extra cover', 'Third man', 'Deep mid-wicket'], rng),
      };
    case 'FOUR':
      return {
        extraType: 'NONE',
        runsOffBat: 4,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: 'FOUR',
        shotType: pickFrom(['Cover drive', 'Pull', 'Cut', 'Straight drive', 'Flick'], rng),
        shotDirection: pickFrom(['Cover', 'Extra cover', 'Point', 'Fine leg', 'Long-off'], rng),
      };
    case 'SIX':
      return {
        extraType: 'NONE',
        runsOffBat: 6,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: 'SIX',
        shotType: pickFrom(['Lofted drive', 'Pull', 'Sweep'], rng),
        shotDirection: pickFrom(
          ['Long-on', 'Long-off', 'Deep mid-wicket', 'Straight down the ground'],
          rng,
        ),
      };
    case 'WICKET':
      return generateWicketOutcome(state, rng);
    case 'WIDE': {
      const extraRunning = rng() < 0.12 ? 1 : 0;
      return {
        extraType: 'WIDE',
        runsOffBat: 0,
        wideRuns: 1 + extraRunning,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: extraRunning,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: null,
        shotType: null,
        shotDirection: null,
      };
    }
    case 'NO_BALL': {
      const roll = rng();
      const runsOffBat = roll < 0.55 ? 0 : roll < 0.8 ? 1 : roll < 0.94 ? 4 : 6;
      const boundaryType = runsOffBat === 4 ? 'FOUR' : runsOffBat === 6 ? 'SIX' : null;
      const completedRunningRuns = runsOffBat === 1 ? 1 : 0;
      return {
        extraType: 'NO_BALL',
        runsOffBat,
        wideRuns: 0,
        noBallRuns: 1,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType,
        shotType:
          runsOffBat > 0
            ? pickFrom(['Lofted drive', 'Pull', 'Cover drive'], rng)
            : 'Defensive shot',
        shotDirection: runsOffBat > 0 ? pickFrom(['Long-on', 'Cover', 'Mid-wicket'], rng) : null,
      };
    }
    case 'BYE_OR_LEG_BYE': {
      const isBye = rng() < 0.4;
      const runs = rng() < 0.8 ? 1 : 2;
      return {
        extraType: isBye ? 'BYE' : 'LEG_BYE',
        runsOffBat: 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: isBye ? runs : 0,
        legByeRuns: isBye ? 0 : runs,
        completedRunningRuns: runs,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: null,
        shotType: 'Miss',
        shotDirection: pickFrom(['Fine leg', 'Third man'], rng),
      };
    }
  }
}
