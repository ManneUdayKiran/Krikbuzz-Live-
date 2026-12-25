import type { PredictionBucket } from '@krikbuzz/shared';
import { T20_LEGAL_BALLS_PER_OVER } from '../constants/cricket.constants.js';
import type { MatchPhase } from '../types/delivery.types.js';

export function formatOvers(
  legalBalls: number,
  ballsPerOver: number = T20_LEGAL_BALLS_PER_OVER,
): string {
  if (!Number.isInteger(legalBalls) || legalBalls < 0) {
    throw new Error(`Invalid legalBalls count: ${String(legalBalls)}`);
  }
  if (!Number.isInteger(ballsPerOver) || ballsPerOver <= 0) {
    throw new Error(`Invalid ballsPerOver count: ${String(ballsPerOver)}`);
  }

  const completedOvers = Math.floor(legalBalls / ballsPerOver);
  const remainingBalls = legalBalls % ballsPerOver;
  return `${completedOvers}.${remainingBalls}`;
}

export function getMatchPhase(
  completedLegalBalls: number,
  oversPerInnings = 20,
  ballsPerOver: number = T20_LEGAL_BALLS_PER_OVER,
): MatchPhase {
  if (oversPerInnings === 20 && ballsPerOver === 6) {
    if (completedLegalBalls < 36) {
      return 'POWERPLAY';
    }
    if (completedLegalBalls < 90) {
      return 'MIDDLE';
    }
    return 'DEATH';
  }

  const totalLegalBalls = Math.max(1, oversPerInnings * ballsPerOver);
  const ratio = completedLegalBalls / totalLegalBalls;
  if (ratio < 0.3) {
    return 'POWERPLAY';
  }
  if (ratio < 0.75) {
    return 'MIDDLE';
  }
  return 'DEATH';
}

export function getPredictionBucket(overRuns: number): PredictionBucket {
  if (!Number.isInteger(overRuns) || overRuns < 0) {
    throw new Error(`Invalid over runs total for bucket classification: ${String(overRuns)}`);
  }
  if (overRuns <= 5) {
    return '0-5';
  }
  if (overRuns <= 10) {
    return '6-10';
  }
  return '11+';
}
