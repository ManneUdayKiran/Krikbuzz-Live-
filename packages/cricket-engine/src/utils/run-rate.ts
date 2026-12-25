import { T20_LEGAL_BALLS_PER_OVER } from '../constants/cricket.constants.js';

function roundTo2(value: number): number {
  return Number(value.toFixed(2));
}

export function calculateCurrentRunRate(
  totalRuns: number,
  legalBalls: number,
  ballsPerOver: number = T20_LEGAL_BALLS_PER_OVER,
): number {
  if (legalBalls <= 0 || ballsPerOver <= 0) {
    return 0;
  }
  return roundTo2((totalRuns * ballsPerOver) / legalBalls);
}

export function calculateRequiredRunRate(
  target: number | null,
  currentRuns: number,
  legalBalls: number,
  maxLegalBalls: number,
  ballsPerOver: number = T20_LEGAL_BALLS_PER_OVER,
): number | null {
  if (target === null) {
    return null;
  }
  const remainingRuns = Math.max(0, target - currentRuns);
  if (remainingRuns === 0) {
    return 0;
  }
  const remainingLegalBalls = Math.max(0, maxLegalBalls - legalBalls);
  if (remainingLegalBalls === 0) {
    return null;
  }
  return roundTo2((remainingRuns * ballsPerOver) / remainingLegalBalls);
}

export function calculateStrikeRate(runs: number, ballsFaced: number): number {
  if (ballsFaced <= 0) {
    return 0;
  }
  return roundTo2((runs * 100) / ballsFaced);
}

export function calculateEconomy(
  runsConceded: number,
  legalBallsBowled: number,
  ballsPerOver: number = T20_LEGAL_BALLS_PER_OVER,
): number {
  if (legalBallsBowled <= 0 || ballsPerOver <= 0) {
    return 0;
  }
  return roundTo2((runsConceded * ballsPerOver) / legalBallsBowled);
}
