import type { PredictionBucket } from '@krikbuzz/shared';
import type { EngineOverState } from '../types/match-state.types.js';
import { getPredictionBucket } from '../utils/overs.js';

export interface OverUpdateResult {
  nextOver: EngineOverState;
  overCompleted: boolean;
  overAbandoned: boolean;
  actualBucket: PredictionBucket | null;
}

export function updateOverState(params: {
  previousOver: EngineOverState;
  bowlerId: string;
  totalRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  inningsEnded: boolean;
  ballsPerOver: number;
}): OverUpdateResult {
  const { previousOver, bowlerId, totalRuns, isLegal, isWicket, inningsEnded, ballsPerOver } =
    params;

  const nextLegalBalls = previousOver.legalBalls + (isLegal ? 1 : 0);
  const nextTotalDeliveries = previousOver.totalDeliveries + 1;
  const nextTotalRuns = previousOver.totalRuns + totalRuns;
  const nextWickets = previousOver.wickets + (isWicket ? 1 : 0);

  if (nextLegalBalls > ballsPerOver) {
    throw new Error(`Over ${previousOver.overNumber} cannot exceed ${ballsPerOver} legal balls`);
  }

  const reachedFullOver = nextLegalBalls === ballsPerOver;
  const overCompleted = reachedFullOver;
  const overAbandoned = inningsEnded && !reachedFullOver;

  const nextStatus = overCompleted ? 'COMPLETED' : overAbandoned ? 'ABANDONED' : 'IN_PROGRESS';

  const actualBucket = overCompleted ? getPredictionBucket(nextTotalRuns) : null;

  return {
    nextOver: {
      overNumber: previousOver.overNumber,
      status: nextStatus,
      bowlerId: previousOver.bowlerId ?? bowlerId,
      totalRuns: nextTotalRuns,
      wickets: nextWickets,
      legalBalls: nextLegalBalls,
      totalDeliveries: nextTotalDeliveries,
    },
    overCompleted,
    overAbandoned,
    actualBucket,
  };
}
