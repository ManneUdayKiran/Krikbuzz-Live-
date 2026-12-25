import { MAX_WICKETS_PER_INNINGS } from '../constants/cricket.constants.js';

export function shouldCompleteInnings(params: {
  inningsNumber: 1 | 2;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  target: number | null;
  maxLegalBalls: number;
}): boolean {
  const { inningsNumber, totalRuns, wickets, legalBalls, target, maxLegalBalls } = params;

  if (wickets >= MAX_WICKETS_PER_INNINGS) {
    return true;
  }
  if (legalBalls >= maxLegalBalls) {
    return true;
  }
  if (inningsNumber === 2 && target !== null && totalRuns >= target) {
    return true;
  }

  return false;
}
