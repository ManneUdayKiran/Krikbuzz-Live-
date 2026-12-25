import type { EnginePlayer } from '../types/match-state.types.js';
import type { BallHistoryRecord, BatterStatLine } from '../types/scorecard.types.js';
import { calculateStrikeRate } from '../utils/run-rate.js';

function formatDismissal(ball: BallHistoryRecord, playerNames: Map<string, string>): string {
  const bowlerName = playerNames.get(ball.bowlerId) ?? 'Bowler';
  const fielderName = ball.fielderId ? (playerNames.get(ball.fielderId) ?? 'Fielder') : null;

  switch (ball.wicketType) {
    case 'BOWLED':
      return `b ${bowlerName}`;
    case 'LBW':
      return `lbw b ${bowlerName}`;
    case 'CAUGHT':
      return fielderName ? `c ${fielderName} b ${bowlerName}` : `c & b ${bowlerName}`;
    case 'STUMPED':
      return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
    case 'HIT_WICKET':
      return `hit wicket b ${bowlerName}`;
    case 'RUN_OUT':
      return fielderName ? `run out (${fielderName})` : 'run out';
    default:
      return 'out';
  }
}

export function computeBattingStats(params: {
  battingXI: EnginePlayer[];
  balls: BallHistoryRecord[];
  currentStrikerId: string | null;
  currentNonStrikerId: string | null;
  playerNames: Map<string, string>;
}): BatterStatLine[] {
  const { battingXI, balls, currentStrikerId, currentNonStrikerId, playerNames } = params;

  const statsMap = new Map<string, BatterStatLine>();
  const appearedOrder: string[] = [];

  const ensureBatter = (playerId: string) => {
    let entry = statsMap.get(playerId);
    if (!entry) {
      const player = battingXI.find((p) => p.id === playerId);
      entry = {
        playerId,
        name: player?.name ?? playerNames.get(playerId) ?? 'Unknown',
        shortName: player?.shortName ?? 'Unknown',
        battingPosition: player?.battingPosition ?? 99,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isDismissed: false,
        isStriker: playerId === currentStrikerId,
        isNonStriker: playerId === currentNonStrikerId,
        dismissalType: null,
        dismissalDescription: null,
      };
      statsMap.set(playerId, entry);
      appearedOrder.push(playerId);
    }
    return entry;
  };

  for (const ball of balls) {
    const striker = ensureBatter(ball.strikerId);
    ensureBatter(ball.nonStrikerId);

    striker.runs += ball.runsOffBat;
    // Wides and no-balls do not count as batter balls faced under this documented convention.
    if (ball.isLegal) {
      striker.ballsFaced += 1;
    }
    if (ball.boundaryType === 'FOUR') {
      striker.fours += 1;
    } else if (ball.boundaryType === 'SIX') {
      striker.sixes += 1;
    }

    if (ball.isWicket && ball.dismissedPlayerId) {
      const dismissed = ensureBatter(ball.dismissedPlayerId);
      dismissed.isDismissed = true;
      dismissed.dismissalType = ball.wicketType;
      dismissed.dismissalDescription = formatDismissal(ball, playerNames);
    }
  }

  if (currentStrikerId) ensureBatter(currentStrikerId);
  if (currentNonStrikerId) ensureBatter(currentNonStrikerId);

  return appearedOrder
    .map((id) => {
      const stat = statsMap.get(id)!;
      return {
        ...stat,
        strikeRate: calculateStrikeRate(stat.runs, stat.ballsFaced),
      };
    })
    .sort((a, b) => a.battingPosition - b.battingPosition);
}
