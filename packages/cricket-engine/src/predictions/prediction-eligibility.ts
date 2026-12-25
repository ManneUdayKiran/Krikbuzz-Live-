export type PredictionEligibilityCycleStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
export type PredictionEligibilityInningsStatus = 'NOT_STARTED' | 'LIVE' | 'COMPLETED';
export type PredictionEligibilityOverStatus =
  'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';

export interface EligibilityOverSnapshot {
  id: string;
  overNumber: number;
  status: PredictionEligibilityOverStatus;
  startedAt: Date | null;
  totalDeliveries: number;
  legalBalls: number;
}

export interface PredictionEligibilityInput {
  matchStatus: 'SCHEDULED' | 'LIVE' | 'COMPLETED';
  cycleStatus: PredictionEligibilityCycleStatus | null;
  cycleNumber: number | null;
  inningsStatus: PredictionEligibilityInningsStatus | null;
  inningsNumber: number | null;
  oversPerInnings: number;
  ballsPerOver: number;
  overs: EligibilityOverSnapshot[];
}

export type PredictionUnavailabilityReason =
  'MATCH_NOT_LIVE' | 'CYCLE_NOT_LIVE' | 'INNINGS_NOT_LIVE' | 'NO_UPCOMING_OVER';

export interface PredictionEligibilityResult {
  isOpen: boolean;
  cycleNumber: number | null;
  inningsNumber: number | null;
  currentOver: number | null;
  currentOverRemainingLegalBalls: number | null;
  availableOver: number | null;
  availableOverId: string | null;
  reason: PredictionUnavailabilityReason | null;
}

export type PredictionTargetRejectionCode =
  | 'MATCH_CYCLE_CHANGED'
  | 'INNINGS_COMPLETED'
  | 'INVALID_INNINGS_NUMBER'
  | 'INVALID_OVER_NUMBER'
  | 'OVER_ABANDONED'
  | 'PREDICTION_LOCKED'
  | 'PREDICTION_NOT_AVAILABLE';

export function resolvePredictionEligibility(
  input: PredictionEligibilityInput,
): PredictionEligibilityResult {
  if (input.matchStatus !== 'LIVE') {
    return {
      isOpen: false,
      cycleNumber: input.cycleNumber,
      inningsNumber: input.inningsNumber,
      currentOver: null,
      currentOverRemainingLegalBalls: null,
      availableOver: null,
      availableOverId: null,
      reason: 'MATCH_NOT_LIVE',
    };
  }

  if (input.cycleStatus !== 'LIVE' || input.cycleNumber === null) {
    return {
      isOpen: false,
      cycleNumber: input.cycleNumber,
      inningsNumber: input.inningsNumber,
      currentOver: null,
      currentOverRemainingLegalBalls: null,
      availableOver: null,
      availableOverId: null,
      reason: 'CYCLE_NOT_LIVE',
    };
  }

  if (input.inningsStatus !== 'LIVE' || input.inningsNumber === null) {
    return {
      isOpen: false,
      cycleNumber: input.cycleNumber,
      inningsNumber: input.inningsNumber,
      currentOver: null,
      currentOverRemainingLegalBalls: null,
      availableOver: null,
      availableOverId: null,
      reason: 'INNINGS_NOT_LIVE',
    };
  }

  const sortedOvers = [...input.overs].sort((a, b) => a.overNumber - b.overNumber);
  const inProgressOver = sortedOvers.find((o) => o.status === 'IN_PROGRESS') ?? null;
  const highestStartedOrCompleted = sortedOvers.reduce((maxOver, o) => {
    const started = o.status !== 'UPCOMING' || o.startedAt !== null || o.totalDeliveries > 0;
    return started && o.overNumber > maxOver ? o.overNumber : maxOver;
  }, 0);

  // An upcoming over is eligible ONLY if it is strictly untouched and immediately follows the active/completed frontier.
  const nextUpcoming =
    sortedOvers.find(
      (o) =>
        o.overNumber > highestStartedOrCompleted &&
        o.status === 'UPCOMING' &&
        o.startedAt === null &&
        o.totalDeliveries === 0,
    ) ?? null;

  const currentOverNumber =
    inProgressOver?.overNumber ??
    (highestStartedOrCompleted > 0 ? highestStartedOrCompleted : null);

  const remainingBalls = inProgressOver
    ? Math.max(0, input.ballsPerOver - inProgressOver.legalBalls)
    : null;

  if (!nextUpcoming || nextUpcoming.overNumber > input.oversPerInnings) {
    return {
      isOpen: false,
      cycleNumber: input.cycleNumber,
      inningsNumber: input.inningsNumber,
      currentOver: currentOverNumber,
      currentOverRemainingLegalBalls: remainingBalls,
      availableOver: null,
      availableOverId: null,
      reason: 'NO_UPCOMING_OVER',
    };
  }

  return {
    isOpen: true,
    cycleNumber: input.cycleNumber,
    inningsNumber: input.inningsNumber,
    currentOver: currentOverNumber,
    currentOverRemainingLegalBalls: remainingBalls,
    availableOver: nextUpcoming.overNumber,
    availableOverId: nextUpcoming.id,
    reason: null,
  };
}

export function validatePredictionTarget(params: {
  input: PredictionEligibilityInput;
  requestedInnings: number;
  requestedOver: number;
  expectedCycle?: number;
}):
  | { ok: true; overId: string; eligibility: PredictionEligibilityResult }
  | {
      ok: false;
      code: PredictionTargetRejectionCode;
      message: string;
    } {
  const { input, requestedInnings, requestedOver, expectedCycle } = params;

  if (expectedCycle !== undefined && input.cycleNumber !== expectedCycle) {
    return {
      ok: false,
      code: 'MATCH_CYCLE_CHANGED',
      message: 'The match cycle has changed. Please refresh and predict on the active match.',
    };
  }

  if (!Number.isInteger(requestedInnings) || requestedInnings < 1 || requestedInnings > 2) {
    return {
      ok: false,
      code: 'INVALID_INNINGS_NUMBER',
      message: 'Innings must be 1 or 2.',
    };
  }

  if (
    !Number.isInteger(requestedOver) ||
    requestedOver < 1 ||
    requestedOver > input.oversPerInnings
  ) {
    return {
      ok: false,
      code: 'INVALID_OVER_NUMBER',
      message: `Over must be between 1 and ${input.oversPerInnings}.`,
    };
  }

  if (input.cycleStatus !== 'LIVE') {
    return {
      ok: false,
      code: 'PREDICTION_NOT_AVAILABLE',
      message: 'Predictions are not currently open for this match cycle.',
    };
  }

  if (input.inningsNumber === null || requestedInnings !== input.inningsNumber) {
    if (input.inningsNumber !== null && requestedInnings < input.inningsNumber) {
      return {
        ok: false,
        code: 'INNINGS_COMPLETED',
        message: `Innings ${requestedInnings} has already completed.`,
      };
    }
    return {
      ok: false,
      code: 'INVALID_INNINGS_NUMBER',
      message: `Innings ${requestedInnings} is not active right now.`,
    };
  }

  if (input.inningsStatus !== 'LIVE') {
    return {
      ok: false,
      code: 'INNINGS_COMPLETED',
      message: 'This innings is no longer active for predictions.',
    };
  }

  const targetOver = input.overs.find((o) => o.overNumber === requestedOver);
  if (!targetOver) {
    return {
      ok: false,
      code: 'INVALID_OVER_NUMBER',
      message: `Over ${requestedOver} does not exist in innings ${requestedInnings}.`,
    };
  }

  if (targetOver.status === 'ABANDONED') {
    return {
      ok: false,
      code: 'OVER_ABANDONED',
      message: `Over ${requestedOver} has been abandoned.`,
    };
  }

  if (
    targetOver.status !== 'UPCOMING' ||
    targetOver.startedAt !== null ||
    targetOver.totalDeliveries > 0
  ) {
    return {
      ok: false,
      code: 'PREDICTION_LOCKED',
      message: 'Predictions are closed because this over has started.',
    };
  }

  const eligibility = resolvePredictionEligibility(input);
  if (
    !eligibility.isOpen ||
    eligibility.availableOver !== requestedOver ||
    !eligibility.availableOverId
  ) {
    return {
      ok: false,
      code: 'PREDICTION_NOT_AVAILABLE',
      message:
        eligibility.availableOver !== null
          ? `Only Over ${eligibility.availableOver} is currently open for predictions.`
          : 'No upcoming over is open for predictions right now.',
    };
  }

  return {
    ok: true,
    overId: eligibility.availableOverId,
    eligibility,
  };
}
