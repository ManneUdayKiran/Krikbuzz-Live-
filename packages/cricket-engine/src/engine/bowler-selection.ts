import type { MatchPhase } from '../types/delivery.types.js';
import type { EnginePlayer } from '../types/match-state.types.js';
import type { RngFn } from '../utils/weighted-random.js';

const FAST_STYLES = new Set([
  'RIGHT_ARM_FAST',
  'LEFT_ARM_FAST',
  'RIGHT_ARM_MEDIUM',
  'LEFT_ARM_MEDIUM',
]);
const SPIN_STYLES = new Set(['OFF_SPIN', 'LEG_SPIN', 'LEFT_ARM_ORTHODOX', 'LEFT_ARM_WRIST_SPIN']);

export function isEligibleSpecialistBowler(player: EnginePlayer): boolean {
  return (
    (player.role === 'BOWLER' || player.role === 'ALL_ROUNDER') && player.bowlingStyle !== 'NONE'
  );
}

/**
 * Mathematical feasibility lookahead ensuring that picking `candidateId` for the next over
 * does not violate the consecutive-overs ban or exhaust quotas for the remaining `M` overs.
 */
export function isBowlerSelectionFeasible(
  quotas: Record<string, number>,
  candidateId: string,
  remainingOversIncludingThis: number,
): boolean {
  if (remainingOversIncludingThis <= 1) {
    return (quotas[candidateId] ?? 0) >= 1;
  }

  const m = remainingOversIncludingThis - 1;
  const floorHalf = Math.floor(m / 2);
  const ceilHalf = Math.ceil(m / 2);

  const candidateRemaining = (quotas[candidateId] ?? 0) - 1;
  if (candidateRemaining < 0) {
    return false;
  }

  let totalUsable = Math.min(candidateRemaining, floorHalf);
  let otherBowlerAvailable = false;

  for (const [playerId, quota] of Object.entries(quotas)) {
    if (playerId === candidateId || quota <= 0) {
      continue;
    }
    otherBowlerAvailable = true;
    totalUsable += Math.min(quota, ceilHalf);
  }

  return otherBowlerAvailable && totalUsable >= m;
}

function getPhaseAffinityScore(player: EnginePlayer, phase: MatchPhase): number {
  const isFast = FAST_STYLES.has(player.bowlingStyle);
  const isSpin = SPIN_STYLES.has(player.bowlingStyle);

  switch (phase) {
    case 'POWERPLAY':
      return isFast ? 3 : player.role === 'BOWLER' ? 2 : 1;
    case 'MIDDLE':
      return isSpin ? 3 : player.role === 'ALL_ROUNDER' ? 2 : 1;
    case 'DEATH':
      return isFast && player.role === 'BOWLER' ? 4 : isFast ? 3 : 1;
  }
}

export function buildRemainingBowlerQuotas(
  bowlingXI: EnginePlayer[],
  bowlerOversCompleted: Record<string, number>,
  maxOversPerBowler: number,
): Record<string, number> {
  const pool = bowlingXI.filter(isEligibleSpecialistBowler);
  const effectivePool =
    pool.length >= 5 ? pool : bowlingXI.filter((p) => p.bowlingStyle !== 'NONE');

  const quotas: Record<string, number> = {};
  for (const player of effectivePool) {
    const bowled = bowlerOversCompleted[player.id] ?? 0;
    quotas[player.id] = Math.max(0, maxOversPerBowler - bowled);
  }
  return quotas;
}

export function selectNextBowler(params: {
  bowlingXI: EnginePlayer[];
  bowlerOversCompleted: Record<string, number>;
  lastOverBowlerId: string | null;
  nextOverNumber: number;
  oversPerInnings: number;
  maxOversPerBowler: number;
  phase: MatchPhase;
  rng?: RngFn;
}): string {
  const {
    bowlingXI,
    bowlerOversCompleted,
    lastOverBowlerId,
    nextOverNumber,
    oversPerInnings,
    maxOversPerBowler,
    phase,
    rng,
  } = params;

  const remainingOvers = oversPerInnings - nextOverNumber + 1;
  if (remainingOvers <= 0) {
    throw new Error('Cannot select bowler when no overs remain in the innings');
  }

  const quotas = buildRemainingBowlerQuotas(bowlingXI, bowlerOversCompleted, maxOversPerBowler);
  const pool = bowlingXI.filter((p) => (quotas[p.id] ?? 0) > 0 && p.id !== lastOverBowlerId);

  const feasible = pool.filter((candidate) =>
    isBowlerSelectionFeasible(quotas, candidate.id, remainingOvers),
  );

  if (feasible.length === 0) {
    throw new Error(
      `No eligible bowler available for over ${nextOverNumber} without violating bowling limits`,
    );
  }

  const scored = feasible.map((candidate) => ({
    player: candidate,
    score:
      getPhaseAffinityScore(candidate, phase) * 10 +
      (quotas[candidate.id] ?? 0) * 3 +
      (rng ? rng() * 2 : 0),
  }));

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.player.battingPosition - b.player.battingPosition;
  });

  return scored[0]!.player.id;
}
