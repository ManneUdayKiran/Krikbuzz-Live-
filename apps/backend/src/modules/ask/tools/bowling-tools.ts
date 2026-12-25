import type { BowlerStatLine } from '@krikbuzz/cricket-engine';
import type { AskStructuredIntent } from '@krikbuzz/shared';
import type { VerifiedFactPayload } from '../ask.types.js';
import {
  aggregateCycleBowlingStats,
  buildNoDataFact,
  getActiveOversLabel,
  type AskToolContext,
} from './tool-helpers.js';

function noBowlerRecord(ctx: AskToolContext, label: string): VerifiedFactPayload {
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
      clarificationMessage: 'Which bowler would you like bowling statistics for?',
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }
  return buildNoDataFact(
    ctx,
    label,
    `${player.name} has not bowled in ${ctx.scope.scopeLabel} yet.`,
  );
}

export function getBowlingLeaderTool(
  ctx: AskToolContext,
  kind: 'TOP_WICKET_TAKER' | 'BEST_ECONOMY' | 'MOST_DOT_BALLS' | 'MOST_RUNS_CONCEDED',
): VerifiedFactPayload {
  const stats = aggregateCycleBowlingStats(ctx);
  if (stats.length === 0) {
    return buildNoDataFact(ctx, kind, 'No bowling records exist yet in this match scope.');
  }

  let eligible = stats;
  if (kind === 'BEST_ECONOMY') {
    eligible = stats.filter((b) => b.legalBalls > 0);
    if (eligible.length === 0) {
      return buildNoDataFact(
        ctx,
        'Best economy',
        'No bowler has completed a legal delivery yet, so economy rates are unavailable.',
      );
    }
  }

  const pickVal = (b: BowlerStatLine): number => {
    switch (kind) {
      case 'TOP_WICKET_TAKER':
        return b.wickets;
      case 'BEST_ECONOMY':
        return b.economy;
      case 'MOST_DOT_BALLS':
        return b.dotBalls;
      case 'MOST_RUNS_CONCEDED':
        return b.runsConceded;
    }
  };

  const targetVal =
    kind === 'BEST_ECONOMY'
      ? Math.min(...eligible.map(pickVal))
      : Math.max(...eligible.map(pickVal));

  if (kind === 'TOP_WICKET_TAKER' && targetVal === 0) {
    return buildNoDataFact(
      ctx,
      'Top wicket-taker',
      'No bowler has taken a wicket in this match yet.',
    );
  }
  if (kind === 'MOST_DOT_BALLS' && targetVal === 0) {
    return buildNoDataFact(ctx, 'Most dot balls', 'No dot balls have been recorded yet.');
  }

  const leaders = eligible.filter((b) => pickVal(b) === targetVal);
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
      kind === 'TOP_WICKET_TAKER'
        ? 'Bowler-credited wickets'
        : kind === 'BEST_ECONOMY'
          ? 'Bowling economy'
          : kind === 'MOST_DOT_BALLS'
            ? 'Dot balls bowled'
            : 'Runs conceded',
    language: ctx.structuredIntent.language,
    facts: {
      leaders: leaders.map((l) => ({
        playerId: l.playerId,
        name: l.name,
        overs: l.overs,
        wickets: l.wickets,
        runsConceded: l.runsConceded,
        economy: l.economy,
        dotBalls: l.dotBalls,
      })),
      targetValue: targetVal,
      joint,
    },
    allowedNumbers: leaders.flatMap((l) => [
      Number(l.overs),
      l.wickets,
      l.runsConceded,
      l.economy,
      l.dotBalls,
    ]),
    allowedEntities: leaders.map((l) => l.name),
    contextUpdate: {
      playerId: joint ? null : first.playerId,
      playerName: joint ? null : first.name,
      jointLeaders: joint,
    },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getPlayerBowlingTool(
  ctx: AskToolContext,
  intent: AskStructuredIntent['intent'],
): VerifiedFactPayload {
  const stats = aggregateCycleBowlingStats(ctx);
  if (!ctx.resolvedPlayer) {
    return noBowlerRecord(ctx, intent);
  }
  const bowler = stats.find((b) => b.playerId === ctx.resolvedPlayer!.id);
  if (!bowler) {
    return noBowlerRecord(ctx, intent);
  }

  if (intent === 'PLAYER_ECONOMY' && bowler.legalBalls === 0) {
    return buildNoDataFact(
      ctx,
      'Bowling economy',
      `${bowler.name} has not bowled a legal delivery yet, so an economy rate is unavailable.`,
    );
  }

  if (intent === 'WICKET_DETAILS') {
    const allBalls = ctx.scope.cycleInnings.flatMap((i) => i.balls);
    const dismissedByBowler = allBalls
      .filter((b) => b.isWicket && b.creditedToBowler && b.bowlerId === bowler.playerId)
      .map((b) => ({
        seq: b.seq,
        dismissedPlayer: b.dismissedPlayerId
          ? (ctx.playerNameMap.get(b.dismissedPlayerId) ?? 'Unknown')
          : 'Unknown',
        wicketType: b.wicketType,
        scoreAfter: b.inningsRunsAfter,
        wicketsAfter: b.inningsWicketsAfter,
      }));
    if (dismissedByBowler.length === 0) {
      return buildNoDataFact(
        ctx,
        'Wicket details',
        `${bowler.name} has not taken a credited wicket in ${ctx.scope.scopeLabel} yet.`,
      );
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
      statisticLabel: 'Bowler wicket details',
      language: ctx.structuredIntent.language,
      facts: {
        name: bowler.name,
        wickets: bowler.wickets,
        dismissals: dismissedByBowler,
      },
      allowedNumbers: [
        bowler.wickets,
        ...dismissedByBowler.flatMap((d) => [d.scoreAfter, d.wicketsAfter]),
      ],
      allowedEntities: [bowler.name, ...dismissedByBowler.map((d) => d.dismissedPlayer)],
      contextUpdate: {
        playerId: bowler.playerId,
        playerName: bowler.name,
        jointLeaders: false,
      },
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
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
    statisticLabel: 'Player bowling statistics',
    language: ctx.structuredIntent.language,
    facts: {
      playerId: bowler.playerId,
      name: bowler.name,
      overs: bowler.overs,
      legalBalls: bowler.legalBalls,
      maidens: bowler.maidens,
      runsConceded: bowler.runsConceded,
      wickets: bowler.wickets,
      economy: bowler.economy,
      dotBalls: bowler.dotBalls,
      wides: bowler.wides,
      noBalls: bowler.noBalls,
    },
    allowedNumbers: [
      Number(bowler.overs),
      bowler.legalBalls,
      bowler.maidens,
      bowler.runsConceded,
      bowler.wickets,
      bowler.economy,
      bowler.dotBalls,
    ],
    allowedEntities: [bowler.name],
    contextUpdate: {
      playerId: bowler.playerId,
      playerName: bowler.name,
      jointLeaders: false,
    },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}
