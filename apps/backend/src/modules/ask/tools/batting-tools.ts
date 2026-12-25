import type { BatterStatLine } from '@krikbuzz/cricket-engine';
import type { AskStructuredIntent } from '@krikbuzz/shared';
import type { VerifiedFactPayload } from '../ask.types.js';
import {
  aggregateCycleBattingStats,
  buildNoDataFact,
  getActiveOversLabel,
  type AskToolContext,
} from './tool-helpers.js';

function noBatterRecord(ctx: AskToolContext, label: string): VerifiedFactPayload {
  const player = ctx.resolvedPlayer;
  if (!player) {
    return {
      status: 'AMBIGUOUS',
      answerType: 'clarification',
      intent: ctx.structuredIntent.intent,
      matchId: ctx.snapshot.matchId,
      cycle: ctx.snapshot.cycle?.cycleNumber ?? 0,
      snapshotSeq: ctx.snapshot.currentSeq,
      scope: ctx.scope.effectiveScope,
      scopeLabel: ctx.scope.scopeLabel,
      statisticLabel: label,
      language: ctx.structuredIntent.language,
      facts: {},
      allowedNumbers: [],
      allowedEntities: [],
      clarificationMessage: 'Which player would you like batting statistics for?',
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }
  return buildNoDataFact(
    ctx,
    label,
    `${player.name} has not batted yet in ${ctx.scope.scopeLabel}.`,
  );
}

function findTargetBatterStat(ctx: AskToolContext, stats: BatterStatLine[]): BatterStatLine | null {
  if (!ctx.resolvedPlayer) return null;
  return stats.find((s) => s.playerId === ctx.resolvedPlayer!.id) ?? null;
}

export function getBattingLeaderTool(
  ctx: AskToolContext,
  kind: 'TOP_SCORER' | 'MOST_SIXES' | 'MOST_FOURS' | 'HIGHEST_STRIKE_RATE',
): VerifiedFactPayload {
  const stats = aggregateCycleBattingStats(ctx);
  if (stats.length === 0) {
    return buildNoDataFact(ctx, kind, 'No batting records exist yet in this match scope.');
  }

  let eligible = stats;
  if (kind === 'HIGHEST_STRIKE_RATE') {
    eligible = stats.filter((s) => s.ballsFaced > 0);
    if (eligible.length === 0) {
      return buildNoDataFact(
        ctx,
        'Highest strike rate',
        'No batter has faced a legal delivery yet, so strike rates are unavailable.',
      );
    }
  }

  const metricValue = (s: BatterStatLine): number => {
    switch (kind) {
      case 'TOP_SCORER':
        return s.runs;
      case 'MOST_SIXES':
        return s.sixes;
      case 'MOST_FOURS':
        return s.fours;
      case 'HIGHEST_STRIKE_RATE':
        return s.strikeRate;
    }
  };

  const maxVal = Math.max(...eligible.map(metricValue));
  if ((kind === 'MOST_SIXES' || kind === 'MOST_FOURS') && maxVal === 0) {
    return buildNoDataFact(
      ctx,
      kind,
      kind === 'MOST_SIXES'
        ? 'No sixes have been hit yet in this match scope.'
        : 'No fours have been hit yet in this match scope.',
    );
  }

  const leaders = eligible.filter((s) => metricValue(s) === maxVal);
  const joint = leaders.length > 1;
  const first = leaders[0]!;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: kind,
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle?.cycleNumber ?? 1,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel:
      kind === 'TOP_SCORER'
        ? 'Runs off the bat'
        : kind === 'MOST_SIXES'
          ? 'Most sixes'
          : kind === 'MOST_FOURS'
            ? 'Most fours'
            : 'Highest strike rate',
    language: ctx.structuredIntent.language,
    facts: {
      leaders: leaders.map((l) => ({
        playerId: l.playerId,
        name: l.name,
        runs: l.runs,
        ballsFaced: l.ballsFaced,
        fours: l.fours,
        sixes: l.sixes,
        strikeRate: l.strikeRate,
      })),
      maxValue: maxVal,
      joint,
    },
    allowedNumbers: leaders.flatMap((l) => [l.runs, l.ballsFaced, l.fours, l.sixes, l.strikeRate]),
    allowedEntities: leaders.map((l) => l.name),
    contextUpdate: {
      playerId: joint ? null : first.playerId,
      playerName: joint ? null : first.name,
      jointLeaders: joint,
    },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getPlayerBattingTool(
  ctx: AskToolContext,
  intent: AskStructuredIntent['intent'],
): VerifiedFactPayload {
  const stats = aggregateCycleBattingStats(ctx);
  const batter = findTargetBatterStat(ctx, stats);
  if (!batter) {
    return noBatterRecord(ctx, intent);
  }

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent,
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle?.cycleNumber ?? 1,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Player batting statistics',
    language: ctx.structuredIntent.language,
    facts: {
      playerId: batter.playerId,
      name: batter.name,
      runs: batter.runs,
      ballsFaced: batter.ballsFaced,
      fours: batter.fours,
      sixes: batter.sixes,
      strikeRate: batter.strikeRate,
      isDismissed: batter.isDismissed,
      isStriker: batter.isStriker,
      isNonStriker: batter.isNonStriker,
      dismissalDescription: batter.dismissalDescription,
    },
    allowedNumbers: [batter.runs, batter.ballsFaced, batter.fours, batter.sixes, batter.strikeRate],
    allowedEntities: [batter.name],
    contextUpdate: {
      playerId: batter.playerId,
      playerName: batter.name,
      jointLeaders: false,
    },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function verifyPlayerRunsTool(
  ctx: AskToolContext,
  isMilestone: boolean,
): VerifiedFactPayload {
  const stats = aggregateCycleBattingStats(ctx);
  const batter = findTargetBatterStat(ctx, stats);
  if (!batter) {
    return noBatterRecord(
      ctx,
      isMilestone ? 'Player milestone verification' : 'Player runs verification',
    );
  }

  const threshold = ctx.structuredIntent.comparisonValue ?? (isMilestone ? 50 : null);
  if (threshold === null) {
    return getPlayerBattingTool(ctx, 'PLAYER_RUNS');
  }

  const operator = isMilestone ? 'gte' : ctx.normalized.explicitClaimOperator;
  const verified =
    operator === 'gte'
      ? batter.runs >= threshold
      : operator === 'lt'
        ? batter.runs < threshold
        : batter.runs === threshold;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: isMilestone ? 'VERIFY_PLAYER_MILESTONE' : 'VERIFY_PLAYER_RUNS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle?.cycleNumber ?? 1,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: isMilestone ? 'Batting milestone verification' : 'Player score verification',
    language: ctx.structuredIntent.language,
    facts: {
      playerId: batter.playerId,
      name: batter.name,
      actualRuns: batter.runs,
      ballsFaced: batter.ballsFaced,
      claimedValue: threshold,
      operator,
      verified,
      isMilestone,
    },
    allowedNumbers: [batter.runs, batter.ballsFaced, threshold],
    allowedEntities: [batter.name],
    contextUpdate: {
      playerId: batter.playerId,
      playerName: batter.name,
      jointLeaders: false,
    },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}
