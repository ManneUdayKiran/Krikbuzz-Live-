import type { AuthoritativeWicketRecord } from '@krikbuzz/database';
import type { WicketPushNotificationPayload } from '@krikbuzz/shared';

function formatDismissalLine(wicket: AuthoritativeWicketRecord): string {
  const player = wicket.dismissedPlayerName ?? 'Batter';
  const scorePart =
    wicket.dismissedPlayerRuns !== null && wicket.dismissedPlayerBalls !== null
      ? ` for ${wicket.dismissedPlayerRuns} (${wicket.dismissedPlayerBalls})`
      : wicket.dismissedPlayerRuns !== null
        ? ` for ${wicket.dismissedPlayerRuns}`
        : '';

  switch (wicket.wicketType) {
    case 'BOWLED':
      return `${wicket.bowlerName ?? 'Bowler'} bowls ${player}${scorePart}.`;
    case 'LBW':
      return `${player} out LBW to ${wicket.bowlerName ?? 'bowler'}${scorePart}.`;
    case 'CAUGHT':
      if (wicket.fielderName && wicket.creditedToBowler) {
        return `${player} c ${wicket.fielderName} b ${wicket.bowlerName ?? 'bowler'}${scorePart}.`;
      }
      return `${player} c & b ${wicket.bowlerName ?? 'bowler'}${scorePart}.`;
    case 'STUMPED':
      if (wicket.fielderName) {
        return `${player} st ${wicket.fielderName} b ${wicket.bowlerName ?? 'bowler'}${scorePart}.`;
      }
      return `${player} stumped off ${wicket.bowlerName ?? 'bowler'}${scorePart}.`;
    case 'HIT_WICKET':
      return `${player} hit wicket off ${wicket.bowlerName ?? 'bowler'}${scorePart}.`;
    case 'RUN_OUT':
      // Run-outs never credit the bowler
      return wicket.fielderName
        ? `${player} run out (${wicket.fielderName})${scorePart}.`
        : `${player} run out${scorePart}.`;
    default:
      return `${player} dismissed${scorePart}.`;
  }
}

export function buildWicketPushPayload(
  wicket: AuthoritativeWicketRecord,
  ttlSeconds = 120,
): WicketPushNotificationPayload {
  const title = `WICKET! ${wicket.battingTeamShortName} ${wicket.runs}/${wicket.wickets}`;
  const dismissalLine = formatDismissalLine(wicket);
  const inningsSuffix = wicket.inningsCompleted ? ' · Innings closed' : '';
  const body = `${dismissalLine} ${wicket.overs} overs • ${wicket.battingTeamShortName} vs ${wicket.bowlingTeamShortName}${inningsSuffix}`;

  const safeTtl = Math.max(10, Math.min(ttlSeconds, 86_400));
  const expiresAt = new Date(Date.now() + safeTtl * 1000).toISOString();

  return {
    type: 'wicket',
    matchId: wicket.matchId,
    ballId: wicket.ballId,
    cycle: wicket.cycleNumber,
    innings: wicket.inningsNumber,
    seq: wicket.seq,
    title,
    body,
    url: `/match/${wicket.matchId}?seq=${wicket.seq}`,
    tag: `wicket-${wicket.matchId}-${wicket.seq}`,
    wicketType: wicket.wicketType,
    dismissedPlayer: wicket.dismissedPlayerName,
    dismissedPlayerRuns: wicket.dismissedPlayerRuns,
    dismissedPlayerBalls: wicket.dismissedPlayerBalls,
    bowler: wicket.creditedToBowler ? wicket.bowlerName : null,
    fielder: wicket.fielderName,
    battingTeam: wicket.battingTeamName,
    bowlingTeam: wicket.bowlingTeamName,
    score: {
      runs: wicket.runs,
      wickets: wicket.wickets,
      overs: wicket.overs,
    },
    expiresAt,
  };
}
