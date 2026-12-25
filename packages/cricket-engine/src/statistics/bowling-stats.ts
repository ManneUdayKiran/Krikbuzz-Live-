import { T20_LEGAL_BALLS_PER_OVER } from '../constants/cricket.constants.js';
import type { EnginePlayer } from '../types/match-state.types.js';
import type { BallHistoryRecord, BowlerStatLine } from '../types/scorecard.types.js';
import { formatOvers } from '../utils/overs.js';
import { calculateEconomy } from '../utils/run-rate.js';

export function computeBowlingStats(params: {
  bowlingXI: EnginePlayer[];
  balls: BallHistoryRecord[];
  ballsPerOver?: number;
}): BowlerStatLine[] {
  const { bowlingXI, balls, ballsPerOver = T20_LEGAL_BALLS_PER_OVER } = params;

  const bowlerOrder: string[] = [];
  const statsMap = new Map<
    string,
    {
      playerId: string;
      name: string;
      shortName: string;
      legalBalls: number;
      runsConceded: number;
      wickets: number;
      wides: number;
      noBalls: number;
      dotBalls: number;
      overAgg: Map<number, { bowlerId: string; legalBalls: number; bowlerRuns: number }>;
    }
  >();

  const ensureBowler = (playerId: string) => {
    let entry = statsMap.get(playerId);
    if (!entry) {
      const player = bowlingXI.find((p) => p.id === playerId);
      entry = {
        playerId,
        name: player?.name ?? 'Unknown',
        shortName: player?.shortName ?? 'Unknown',
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
        dotBalls: 0,
        overAgg: new Map(),
      };
      statsMap.set(playerId, entry);
      bowlerOrder.push(playerId);
    }
    return entry;
  };

  for (const ball of balls) {
    const bowler = ensureBowler(ball.bowlerId);
    // Ordinary byes and leg-byes are excluded from bowler runs conceded.
    const bowlerRuns = ball.runsOffBat + ball.wideRuns + ball.noBallRuns;
    bowler.runsConceded += bowlerRuns;

    if (ball.isLegal) {
      bowler.legalBalls += 1;
      if (bowlerRuns === 0) {
        bowler.dotBalls += 1;
      }
    }

    if (ball.wideRuns > 0) {
      bowler.wides += 1;
    }
    if (ball.noBallRuns > 0) {
      bowler.noBalls += 1;
    }
    if (ball.isWicket && ball.creditedToBowler) {
      bowler.wickets += 1;
    }

    const overEntry = bowler.overAgg.get(ball.overNumber) ?? {
      bowlerId: ball.bowlerId,
      legalBalls: 0,
      bowlerRuns: 0,
    };
    if (ball.isLegal) {
      overEntry.legalBalls += 1;
    }
    overEntry.bowlerRuns += bowlerRuns;
    bowler.overAgg.set(ball.overNumber, overEntry);
  }

  return bowlerOrder.map((id) => {
    const entry = statsMap.get(id)!;
    let maidens = 0;
    for (const over of entry.overAgg.values()) {
      if (over.legalBalls === ballsPerOver && over.bowlerRuns === 0) {
        maidens += 1;
      }
    }

    return {
      playerId: entry.playerId,
      name: entry.name,
      shortName: entry.shortName,
      overs: formatOvers(entry.legalBalls, ballsPerOver),
      legalBalls: entry.legalBalls,
      maidens,
      runsConceded: entry.runsConceded,
      wickets: entry.wickets,
      economy: calculateEconomy(entry.runsConceded, entry.legalBalls, ballsPerOver),
      wides: entry.wides,
      noBalls: entry.noBalls,
      dotBalls: entry.dotBalls,
    };
  });
}
