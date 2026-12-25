export interface StrikeRotationResult {
  strikerId: string | null;
  nonStrikerId: string | null;
}

/**
 * Computes the next striker and non-striker after completed running runs and over completion.
 * Boundary runs (4/6) and automatic wide/no-ball penalties must pass completedRunningRuns = 0.
 */
export function rotateStrike(
  strikerId: string | null,
  nonStrikerId: string | null,
  completedRunningRuns: number,
  overCompleted: boolean,
): StrikeRotationResult {
  if (!strikerId || !nonStrikerId) {
    return { strikerId, nonStrikerId };
  }

  const swapFromRuns = completedRunningRuns % 2 === 1;
  const netSwap = swapFromRuns !== overCompleted;

  return netSwap
    ? { strikerId: nonStrikerId, nonStrikerId: strikerId }
    : { strikerId, nonStrikerId };
}
