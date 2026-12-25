import type { BallEvent } from '@krikbuzz/shared';
import { DESIGN_TOKENS } from '../theme/tokens';

export type DeliveryVisualKind = 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra';

export interface DeliveryVisualSpec {
  label: string;
  kind: DeliveryVisualKind;
  tooltip: string;
  bgColor: string;
  textColor: string;
  borderColor: string;
}

export interface CompactDeliveryInput {
  runs: number;
  runsOffBat: number;
  extraType: string;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
  boundaryType: string | null;
  wideRuns?: number;
  noBallRuns?: number;
  byeRuns?: number;
  legByeRuns?: number;
  completedRunningRuns?: number;
}

export function classifyDeliveryVisual(delivery: CompactDeliveryInput): DeliveryVisualSpec {
  const wicketSuffix = delivery.wicketType
    ? ` (${delivery.wicketType.toLowerCase().replace(/_/g, ' ')})`
    : '';

  if (delivery.isWicket) {
    const completed =
      delivery.completedRunningRuns ?? (delivery.extraType === 'NONE' ? delivery.runsOffBat : 0);
    const label = completed > 0 ? `${completed}+W` : 'W';
    return {
      label,
      kind: 'wicket',
      tooltip: `Wicket${wicketSuffix}`,
      bgColor: DESIGN_TOKENS.colors.wicket,
      textColor: '#FFFFFF',
      borderColor: DESIGN_TOKENS.colors.wicket,
    };
  }

  if (delivery.extraType === 'WIDE') {
    const label = delivery.runs > 1 ? `${delivery.runs}Wd` : 'Wd';
    return {
      label,
      kind: 'extra',
      tooltip: `Wide, ${delivery.runs} ${delivery.runs === 1 ? 'extra' : 'extras'}`,
      bgColor: 'rgba(245, 158, 11, 0.18)',
      textColor: DESIGN_TOKENS.colors.warning,
      borderColor: DESIGN_TOKENS.colors.warning,
    };
  }

  if (delivery.extraType === 'NO_BALL') {
    const extraDetail =
      delivery.runsOffBat > 0
        ? `+${delivery.runsOffBat}`
        : delivery.runs > 1
          ? `+${delivery.runs - 1}`
          : '';
    const label = `Nb${extraDetail}`;
    return {
      label,
      kind: 'extra',
      tooltip: `No-ball${delivery.runsOffBat > 0 ? ` plus ${delivery.runsOffBat} off the bat` : ''}`,
      bgColor: 'rgba(245, 158, 11, 0.18)',
      textColor: DESIGN_TOKENS.colors.warning,
      borderColor: DESIGN_TOKENS.colors.warning,
    };
  }

  if (delivery.extraType === 'BYE') {
    const label = delivery.runs > 1 ? `${delivery.runs}B` : 'B';
    return {
      label,
      kind: 'extra',
      tooltip: `${delivery.runs} ${delivery.runs === 1 ? 'bye' : 'byes'}`,
      bgColor: 'rgba(245, 158, 11, 0.16)',
      textColor: DESIGN_TOKENS.colors.warning,
      borderColor: `${DESIGN_TOKENS.colors.warning}88`,
    };
  }

  if (delivery.extraType === 'LEG_BYE') {
    const label = delivery.runs > 1 ? `${delivery.runs}Lb` : 'Lb';
    return {
      label,
      kind: 'extra',
      tooltip: `${delivery.runs} ${delivery.runs === 1 ? 'leg-bye' : 'leg-byes'}`,
      bgColor: 'rgba(245, 158, 11, 0.16)',
      textColor: DESIGN_TOKENS.colors.warning,
      borderColor: `${DESIGN_TOKENS.colors.warning}88`,
    };
  }

  // Only genuine boundaries (boundaryType === 'FOUR' / 'SIX' or ordinary bat 4/6) get boundary colors.
  if (
    delivery.boundaryType === 'SIX' ||
    (delivery.boundaryType === null && delivery.runsOffBat === 6)
  ) {
    return {
      label: '6',
      kind: 'six',
      tooltip: 'Six runs, boundary',
      bgColor: DESIGN_TOKENS.colors.boundarySix,
      textColor: '#FFFFFF',
      borderColor: DESIGN_TOKENS.colors.boundarySix,
    };
  }

  if (
    delivery.boundaryType === 'FOUR' ||
    (delivery.boundaryType === null && delivery.runsOffBat === 4)
  ) {
    return {
      label: '4',
      kind: 'four',
      tooltip: 'Four runs, boundary',
      bgColor: DESIGN_TOKENS.colors.boundaryFour,
      textColor: '#FFFFFF',
      borderColor: DESIGN_TOKENS.colors.boundaryFour,
    };
  }

  if (delivery.runs === 0) {
    return {
      label: '0',
      kind: 'dot',
      tooltip: 'Dot ball, no run',
      bgColor: '#162235',
      textColor: '#94A3B8',
      borderColor: '#2B3B52',
    };
  }

  const runWord =
    delivery.runs === 1
      ? 'Single run'
      : delivery.runs === 2
        ? 'Two runs'
        : delivery.runs === 3
          ? 'Three runs'
          : `${delivery.runs} runs`;

  return {
    label: String(delivery.runs),
    kind: 'run',
    tooltip: runWord,
    bgColor: '#2A384D',
    textColor: '#F8FAFC',
    borderColor: '#3E4F69',
  };
}

export function formatFactualDeliveryText(ball: BallEvent): string {
  const matchup = `${ball.bowler} to ${ball.batsman}`;

  if (ball.isWicket) {
    const how = ball.wicketType ? ball.wicketType.toLowerCase().replace(/_/g, ' ') : 'out';
    const who = ball.dismissedPlayer ?? ball.batsman;
    return `${matchup} — WICKET (${who}, ${how}).`;
  }

  if (ball.extraType === 'WIDE') {
    return `${matchup} — Wide (${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'}).`;
  }

  if (ball.extraType === 'NO_BALL') {
    return ball.runsOffBat > 0
      ? `${matchup} — No-ball + ${ball.runsOffBat} ${ball.runsOffBat === 1 ? 'run' : 'runs'} off the bat.`
      : `${matchup} — No-ball (${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'}).`;
  }

  if (ball.extraType === 'BYE') {
    return `${matchup} — ${ball.runs} ${ball.runs === 1 ? 'bye' : 'byes'}.`;
  }

  if (ball.extraType === 'LEG_BYE') {
    return `${matchup} — ${ball.runs} ${ball.runs === 1 ? 'leg-bye' : 'leg-byes'}.`;
  }

  if (ball.boundaryType === 'SIX') {
    return `${matchup} — SIX.`;
  }

  if (ball.boundaryType === 'FOUR') {
    return `${matchup} — FOUR.`;
  }

  if (ball.runs === 0) {
    return `${matchup} — no run.`;
  }

  return `${matchup} — ${ball.runs} ${ball.runs === 1 ? 'run' : 'runs'}.`;
}

export function formatAriaScoreAnnouncement(ball: BallEvent, teamName: string): string {
  const oversParts = ball.score.overs.split('.');
  const oversNum = Number.parseInt(oversParts[0] ?? '0', 10);
  const ballsNum = Number.parseInt(oversParts[1] ?? '0', 10);
  const outcome = classifyDeliveryVisual(ball).tooltip;
  return `${teamName} ${ball.score.runs} for ${ball.score.wickets} after ${oversNum} overs and ${ballsNum} balls. ${outcome}.`;
}

export function matchesCommentaryFilter(
  ball: BallEvent,
  filter: 'all' | 'boundaries' | 'wickets' | 'fours' | 'sixes' | 'extras',
): boolean {
  switch (filter) {
    case 'boundaries':
      return ball.boundaryType === 'FOUR' || ball.boundaryType === 'SIX';
    case 'fours':
      return ball.boundaryType === 'FOUR';
    case 'sixes':
      return ball.boundaryType === 'SIX';
    case 'wickets':
      return ball.isWicket;
    case 'extras':
      return ball.extraType !== 'NONE';
    case 'all':
    default:
      return true;
  }
}
