import { T20_LEGAL_BALLS_PER_OVER } from '../constants/cricket.constants.js';
import { computePartnerships } from '../engine/partnership-manager.js';
import type { EnginePlayer } from '../types/match-state.types.js';
import type {
  BallHistoryRecord,
  FallOfWicketEntry,
  InningsScorecard,
} from '../types/scorecard.types.js';
import { formatOvers } from '../utils/overs.js';
import { calculateCurrentRunRate } from '../utils/run-rate.js';
import { computeBattingStats } from './batting-stats.js';
import { computeBowlingStats } from './bowling-stats.js';

export function buildInningsScorecard(params: {
  inningsNumber: 1 | 2;
  teamName: string;
  teamShortName: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  battingXI: EnginePlayer[];
  bowlingXI: EnginePlayer[];
  currentStrikerId: string | null;
  currentNonStrikerId: string | null;
  balls: BallHistoryRecord[];
  ballsPerOver?: number;
}): InningsScorecard {
  const {
    inningsNumber,
    teamName,
    teamShortName,
    totalRuns,
    wickets,
    legalBalls,
    wides,
    noBalls,
    byes,
    legByes,
    battingXI,
    bowlingXI,
    currentStrikerId,
    currentNonStrikerId,
    balls,
    ballsPerOver = T20_LEGAL_BALLS_PER_OVER,
  } = params;

  const playerNames = new Map<string, string>();
  for (const player of [...battingXI, ...bowlingXI]) {
    playerNames.set(player.id, player.name);
  }

  const batting = computeBattingStats({
    battingXI,
    balls,
    currentStrikerId,
    currentNonStrikerId,
    playerNames,
  });

  const bowling = computeBowlingStats({
    bowlingXI,
    balls,
    ballsPerOver,
  });

  const { currentPartnership } = computePartnerships(
    balls,
    playerNames,
    currentStrikerId,
    currentNonStrikerId,
  );

  const fallOfWickets: FallOfWicketEntry[] = [];
  for (const ball of balls) {
    if (ball.isWicket && ball.dismissedPlayerId && ball.wicketType) {
      fallOfWickets.push({
        wicketNumber: ball.inningsWicketsAfter,
        score: ball.inningsRunsAfter,
        overs: formatOvers(ball.inningsLegalBallsAfter, ballsPerOver),
        seq: ball.seq,
        dismissedPlayerId: ball.dismissedPlayerId,
        dismissedPlayerName: playerNames.get(ball.dismissedPlayerId) ?? 'Unknown',
        wicketType: ball.wicketType,
      });
    }
  }

  return {
    inningsNumber,
    team: teamName,
    teamShortName,
    runs: totalRuns,
    wickets,
    overs: formatOvers(legalBalls, ballsPerOver),
    legalBalls,
    runRate: calculateCurrentRunRate(totalRuns, legalBalls, ballsPerOver),
    extras: {
      wides,
      noBalls,
      byes,
      legByes,
      total: wides + noBalls + byes + legByes,
    },
    batting,
    bowling,
    partnership: currentPartnership,
    fallOfWickets,
  };
}
