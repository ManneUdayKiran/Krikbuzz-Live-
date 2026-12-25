import type { BallHistoryRecord, PartnershipSummary } from '../types/scorecard.types.js';

export function computePartnerships(
  balls: BallHistoryRecord[],
  playerNames: Map<string, string>,
  currentStrikerId: string | null,
  currentNonStrikerId: string | null,
): {
  currentPartnership: PartnershipSummary | null;
  completedPartnerships: PartnershipSummary[];
} {
  const completedPartnerships: PartnershipSummary[] = [];
  let active: PartnershipSummary | null = null;

  for (const ball of balls) {
    if (!active) {
      active = {
        batter1Id: ball.strikerId,
        batter1Name: playerNames.get(ball.strikerId) ?? 'Unknown',
        batter1Runs: 0,
        batter2Id: ball.nonStrikerId,
        batter2Name: playerNames.get(ball.nonStrikerId) ?? 'Unknown',
        batter2Runs: 0,
        runs: 0,
        legalBalls: 0,
        extras: 0,
        startSeq: ball.seq,
        endSeq: ball.seq,
      };
    }

    active.runs += ball.totalRuns;
    if (ball.isLegal) {
      active.legalBalls += 1;
    }
    if (ball.strikerId === active.batter1Id) {
      active.batter1Runs += ball.runsOffBat;
    } else if (ball.strikerId === active.batter2Id) {
      active.batter2Runs += ball.runsOffBat;
    }
    active.extras += ball.wideRuns + ball.noBallRuns + ball.byeRuns + ball.legByeRuns;
    active.endSeq = ball.seq;

    if (ball.isWicket) {
      completedPartnerships.push(active);
      active = null;
    }
  }

  if (active) {
    return {
      currentPartnership: active,
      completedPartnerships,
    };
  }

  if (currentStrikerId && currentNonStrikerId) {
    return {
      currentPartnership: {
        batter1Id: currentStrikerId,
        batter1Name: playerNames.get(currentStrikerId) ?? 'Unknown',
        batter1Runs: 0,
        batter2Id: currentNonStrikerId,
        batter2Name: playerNames.get(currentNonStrikerId) ?? 'Unknown',
        batter2Runs: 0,
        runs: 0,
        legalBalls: 0,
        extras: 0,
        startSeq: null,
        endSeq: null,
      },
      completedPartnerships,
    };
  }

  return {
    currentPartnership: null,
    completedPartnerships,
  };
}
