export interface PredictionStatRecord {
  status: 'SUBMITTED' | 'LOCKED' | 'SCORED' | 'VOID';
  points: number | null;
  inningsNumber: number;
  overNumber: number;
  createdAt: Date;
}

export interface ComputedPredictionStats {
  totalPredictions: number;
  scoredPredictions: number;
  correctPredictions: number;
  adjacentPredictions: number;
  incorrectPredictions: number;
  pendingPredictions: number;
  voidPredictions: number;
  totalPoints: number;
  accuracy: number | null;
  currentStreak: number;
  bestStreak: number;
}

/**
 * Aggregates personal prediction accuracy, points, and streaks in chronological over order.
 * - VOID and pending predictions are excluded from accuracy and totalPoints.
 * - Exact predictions (+10) increment the streak; adjacent (+3) and incorrect (0) reset it.
 * - VOID predictions neither increment nor break an active exact-prediction streak.
 */
export function computePersonalPredictionStats(
  records: PredictionStatRecord[],
): ComputedPredictionStats {
  const ordered = [...records].sort((a, b) => {
    if (a.inningsNumber !== b.inningsNumber) {
      return a.inningsNumber - b.inningsNumber;
    }
    if (a.overNumber !== b.overNumber) {
      return a.overNumber - b.overNumber;
    }
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  let scoredPredictions = 0;
  let correctPredictions = 0;
  let adjacentPredictions = 0;
  let incorrectPredictions = 0;
  let pendingPredictions = 0;
  let voidPredictions = 0;
  let totalPoints = 0;
  let currentStreak = 0;
  let bestStreak = 0;

  for (const item of ordered) {
    if (item.status === 'VOID') {
      voidPredictions += 1;
      continue;
    }

    if (item.status === 'SUBMITTED' || item.status === 'LOCKED' || item.points === null) {
      pendingPredictions += 1;
      continue;
    }

    scoredPredictions += 1;
    totalPoints += item.points;

    if (item.points === 10) {
      correctPredictions += 1;
      currentStreak += 1;
      if (currentStreak > bestStreak) {
        bestStreak = currentStreak;
      }
    } else if (item.points === 3) {
      adjacentPredictions += 1;
      currentStreak = 0;
    } else {
      incorrectPredictions += 1;
      currentStreak = 0;
    }
  }

  const accuracy =
    scoredPredictions > 0
      ? Number(((correctPredictions / scoredPredictions) * 100).toFixed(2))
      : null;

  return {
    totalPredictions: ordered.length,
    scoredPredictions,
    correctPredictions,
    adjacentPredictions,
    incorrectPredictions,
    pendingPredictions,
    voidPredictions,
    totalPoints,
    accuracy,
    currentStreak,
    bestStreak,
  };
}
