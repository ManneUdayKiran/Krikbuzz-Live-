import {
  calculateCurrentRunRate,
  computeBattingStats,
  computeBowlingStats,
  computePartnerships,
  formatOvers,
  type BallHistoryRecord,
  type EnginePlayer,
} from '@krikbuzz/cricket-engine';
import type { InningsSummaryFacts } from './summary.types.js';

export interface CompletedInningsSummarySource {
  matchId: string;
  oversPerInnings: number;
  ballsPerOver: number;
  cycleId: string;
  cycleNumber: number;
  matchResultType: string | null;
  matchResultDescription: string | null;
  inningsId: string;
  inningsNumber: 1 | 2;
  battingTeamName: string;
  battingTeamShortName: string;
  bowlingTeamName: string;
  bowlingTeamShortName: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  target: number | null;
  sourceSeq: number | null;
  battingXI: EnginePlayer[];
  bowlingXI: EnginePlayer[];
  completedOvers: Array<{ overNumber: number; totalRuns: number; wickets: number }>;
  balls: BallHistoryRecord[];
}

/**
 * Pure deterministic fact extractor for a single completed innings.
 * Always freezes stats strictly to the supplied completed innings deliveries.
 */
export function buildInningsSummaryFacts(
  input: CompletedInningsSummarySource,
): InningsSummaryFacts {
  const playerNames = new Map<string, string>();
  for (const p of [...input.battingXI, ...input.bowlingXI]) {
    playerNames.set(p.id, p.name);
  }

  const batting = computeBattingStats({
    battingXI: input.battingXI,
    balls: input.balls,
    currentStrikerId: null,
    currentNonStrikerId: null,
    playerNames,
  });

  const bowling = computeBowlingStats({
    bowlingXI: input.bowlingXI,
    balls: input.balls,
    ballsPerOver: input.ballsPerOver,
  });

  const { currentPartnership, completedPartnerships } = computePartnerships(
    input.balls,
    playerNames,
    null,
    null,
  );
  const allPartnerships = [
    ...completedPartnerships,
    ...(currentPartnership && currentPartnership.legalBalls > 0 ? [currentPartnership] : []),
  ].filter((p) => p.runs > 0 || p.legalBalls > 0);

  let highestPartnership: InningsSummaryFacts['highestPartnership'] = null;
  if (allPartnerships.length > 0) {
    const sortedP = [...allPartnerships].sort(
      (a, b) => b.runs - a.runs || a.legalBalls - b.legalBalls,
    );
    const best = sortedP[0]!;
    highestPartnership = {
      batter1Name: best.batter1Name,
      batter2Name: best.batter2Name,
      runs: best.runs,
      legalBalls: best.legalBalls,
    };
  }

  let topScorers: InningsSummaryFacts['topScorers'] = [];
  if (batting.length > 0) {
    const maxRuns = Math.max(...batting.map((b) => b.runs));
    topScorers = batting
      .filter((b) => b.runs === maxRuns)
      .map((b) => ({
        name: b.name,
        runs: b.runs,
        ballsFaced: b.ballsFaced,
        fours: b.fours,
        sixes: b.sixes,
      }));
  }

  let leadingBowlers: InningsSummaryFacts['leadingBowlers'] = [];
  const wicketTakers = bowling.filter((b) => b.wickets > 0);
  if (wicketTakers.length > 0) {
    const maxWkts = Math.max(...wicketTakers.map((b) => b.wickets));
    leadingBowlers = wicketTakers
      .filter((b) => b.wickets === maxWkts)
      .sort((a, b) => a.runsConceded - b.runsConceded)
      .map((b) => ({
        name: b.name,
        overs: b.overs,
        wickets: b.wickets,
        runsConceded: b.runsConceded,
        economy: b.economy,
      }));
  }

  let highestCompletedOvers: InningsSummaryFacts['highestCompletedOvers'] = [];
  if (input.completedOvers.length > 0) {
    const maxOverRuns = Math.max(...input.completedOvers.map((o) => o.totalRuns));
    highestCompletedOvers = input.completedOvers
      .filter((o) => o.totalRuns === maxOverRuns)
      .map((o) => ({
        overNumber: o.overNumber,
        runs: o.totalRuns,
        wickets: o.wickets,
      }));
  }

  const ppBalls = input.balls.filter((b) => b.overNumber <= 6);
  const ppCompletedOvers = input.completedOvers.filter((o) => o.overNumber <= 6).length;
  const powerplay =
    ppBalls.length > 0
      ? {
          runs: ppBalls.reduce((s, b) => s + b.totalRuns, 0),
          wickets: ppBalls.filter((b) => b.isWicket).length,
          overs: formatOvers(ppBalls.filter((b) => b.isLegal).length, input.ballsPerOver),
          completedOvers: ppCompletedOvers,
        }
      : null;

  const maxLegalBalls = input.oversPerInnings * input.ballsPerOver;
  let completionReason: InningsSummaryFacts['completionReason'] = 'COMPLETED';
  if (input.inningsNumber === 2 && input.target !== null && input.runs >= input.target) {
    completionReason = 'TARGET_CHASED';
  } else if (input.wickets >= 10) {
    completionReason = 'ALL_OUT';
  } else if (input.legalBalls >= maxLegalBalls) {
    completionReason = 'OVERS_COMPLETED';
  }

  const fours = input.balls.filter((b) => b.boundaryType === 'FOUR').length;
  const sixes = input.balls.filter((b) => b.boundaryType === 'SIX').length;
  const derivedSeq =
    input.sourceSeq ?? (input.balls.length > 0 ? input.balls[input.balls.length - 1]!.seq : null);

  return {
    matchId: input.matchId,
    cycleId: input.cycleId,
    cycleNumber: input.cycleNumber,
    inningsId: input.inningsId,
    inningsNumber: input.inningsNumber,
    battingTeamName: input.battingTeamName,
    battingTeamShortName: input.battingTeamShortName,
    bowlingTeamName: input.bowlingTeamName,
    bowlingTeamShortName: input.bowlingTeamShortName,
    runs: input.runs,
    wickets: input.wickets,
    legalBalls: input.legalBalls,
    overs: formatOvers(input.legalBalls, input.ballsPerOver),
    oversPerInnings: input.oversPerInnings,
    ballsPerOver: input.ballsPerOver,
    runRate: calculateCurrentRunRate(input.runs, input.legalBalls, input.ballsPerOver),
    target: input.target,
    extras: input.extras,
    fours,
    sixes,
    sourceSeq: derivedSeq,
    completionReason,
    matchResultType: input.matchResultType,
    matchResultDescription: input.matchResultDescription,
    topScorers,
    leadingBowlers,
    highestCompletedOvers,
    highestPartnership,
    powerplay,
    allPlayerNames: Array.from(new Set(playerNames.values())),
  };
}
