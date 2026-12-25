import { formatOvers } from '@krikbuzz/cricket-engine';
import type { VerifiedFactPayload } from '../ask.types.js';
import {
  aggregateCycleBattingStats,
  aggregateCycleBowlingStats,
  buildNoDataFact,
  getActiveOversLabel,
  type AskToolContext,
} from './tool-helpers.js';

export function compareBattersTool(ctx: AskToolContext): VerifiedFactPayload {
  if (!ctx.resolvedPlayer || !ctx.resolvedSecondPlayer) {
    return {
      status: 'AMBIGUOUS',
      answerType: 'clarification',
      intent: 'COMPARE_BATTERS',
      matchId: ctx.snapshot.matchId,
      cycle: ctx.snapshot.cycle?.cycleNumber ?? 1,
      snapshotSeq: ctx.snapshot.currentSeq,
      scope: ctx.scope.effectiveScope,
      scopeLabel: ctx.scope.scopeLabel,
      statisticLabel: 'Batter comparison',
      language: ctx.structuredIntent.language,
      facts: {},
      allowedNumbers: [],
      allowedEntities: [],
      clarificationMessage: 'Please name two batters from this match to compare.',
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }

  const battingStats = aggregateCycleBattingStats(ctx);
  const p1 = battingStats.find((s) => s.playerId === ctx.resolvedPlayer!.id);
  const p2 = battingStats.find((s) => s.playerId === ctx.resolvedSecondPlayer!.id);

  if (!p1 && !p2) {
    return buildNoDataFact(
      ctx,
      'Batter comparison',
      `Neither ${ctx.resolvedPlayer.name} nor ${ctx.resolvedSecondPlayer.name} has batted in ${ctx.scope.scopeLabel} yet.`,
    );
  }

  const stat1 = p1 ?? {
    playerId: ctx.resolvedPlayer.id,
    name: ctx.resolvedPlayer.name,
    runs: 0,
    ballsFaced: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    batted: false,
  };
  const stat2 = p2 ?? {
    playerId: ctx.resolvedSecondPlayer.id,
    name: ctx.resolvedSecondPlayer.name,
    runs: 0,
    ballsFaced: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    batted: false,
  };

  const diff = Math.abs(stat1.runs - stat2.runs);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'COMPARE_BATTERS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Batter comparison',
    language: ctx.structuredIntent.language,
    facts: {
      player1: { ...stat1, batted: Boolean(p1) },
      player2: { ...stat2, batted: Boolean(p2) },
      runsDifference: diff,
    },
    allowedNumbers: [
      stat1.runs,
      stat1.ballsFaced,
      stat1.sixes,
      stat1.fours,
      stat1.strikeRate,
      stat2.runs,
      stat2.ballsFaced,
      stat2.sixes,
      stat2.fours,
      stat2.strikeRate,
      diff,
    ],
    allowedEntities: [stat1.name, stat2.name],
    contextUpdate: {
      playerId: stat1.playerId,
      playerName: stat1.name,
      secondPlayerId: stat2.playerId,
      secondPlayerName: stat2.name,
    },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function compareBowlersTool(ctx: AskToolContext): VerifiedFactPayload {
  if (!ctx.resolvedPlayer || !ctx.resolvedSecondPlayer) {
    return {
      status: 'AMBIGUOUS',
      answerType: 'clarification',
      intent: 'COMPARE_BOWLERS',
      matchId: ctx.snapshot.matchId,
      cycle: ctx.snapshot.cycle?.cycleNumber ?? 1,
      snapshotSeq: ctx.snapshot.currentSeq,
      scope: ctx.scope.effectiveScope,
      scopeLabel: ctx.scope.scopeLabel,
      statisticLabel: 'Bowler comparison',
      language: ctx.structuredIntent.language,
      facts: {},
      allowedNumbers: [],
      allowedEntities: [],
      clarificationMessage: 'Please name two bowlers from this match to compare.',
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }

  const bowlingStats = aggregateCycleBowlingStats(ctx);
  const b1 = bowlingStats.find((s) => s.playerId === ctx.resolvedPlayer!.id);
  const b2 = bowlingStats.find((s) => s.playerId === ctx.resolvedSecondPlayer!.id);

  if (!b1 && !b2) {
    return buildNoDataFact(
      ctx,
      'Bowler comparison',
      `Neither ${ctx.resolvedPlayer.name} nor ${ctx.resolvedSecondPlayer.name} has bowled in ${ctx.scope.scopeLabel} yet.`,
    );
  }

  const stat1 = b1 ?? {
    playerId: ctx.resolvedPlayer.id,
    name: ctx.resolvedPlayer.name,
    overs: '0.0',
    wickets: 0,
    runsConceded: 0,
    economy: 0,
    bowled: false,
  };
  const stat2 = b2 ?? {
    playerId: ctx.resolvedSecondPlayer.id,
    name: ctx.resolvedSecondPlayer.name,
    overs: '0.0',
    wickets: 0,
    runsConceded: 0,
    economy: 0,
    bowled: false,
  };

  const economyDiff = Number(Math.abs(stat1.economy - stat2.economy).toFixed(2));

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'COMPARE_BOWLERS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Bowler comparison',
    language: ctx.structuredIntent.language,
    facts: {
      bowler1: { ...stat1, bowled: Boolean(b1) },
      bowler2: { ...stat2, bowled: Boolean(b2) },
      economyDifference: economyDiff,
    },
    allowedNumbers: [
      Number(stat1.overs),
      stat1.wickets,
      stat1.runsConceded,
      stat1.economy,
      Number(stat2.overs),
      stat2.wickets,
      stat2.runsConceded,
      stat2.economy,
      economyDiff,
    ],
    allowedEntities: [stat1.name, stat2.name],
    contextUpdate: {
      playerId: stat1.playerId,
      playerName: stat1.name,
      secondPlayerId: stat2.playerId,
      secondPlayerName: stat2.name,
    },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function compareTeamScoresTool(ctx: AskToolContext): VerifiedFactPayload {
  const inningsList = ctx.scope.cycleInnings.filter(
    (i) => i.status !== 'NOT_STARTED' || i.balls.length > 0,
  );
  if (inningsList.length < 2) {
    const first = inningsList[0];
    if (!first) {
      return buildNoDataFact(ctx, 'Innings comparison', 'No innings data has been recorded yet.');
    }
    const team1 = ctx.teamById.get(first.battingTeamId)!;
    const overs1 = formatOvers(first.legalBalls, ctx.snapshot.ballsPerOver);
    return buildNoDataFact(
      ctx,
      'Innings comparison',
      `Only the 1st innings (${team1.name}: ${first.totalRuns}/${first.wickets} in ${overs1} overs) is available so far.`,
      [first.totalRuns, first.wickets, Number(overs1)],
    );
  }

  const i1 = inningsList[0]!;
  const i2 = inningsList[1]!;
  const t1 = ctx.teamById.get(i1.battingTeamId)!;
  const t2 = ctx.teamById.get(i2.battingTeamId)!;
  const o1 = formatOvers(i1.legalBalls, ctx.snapshot.ballsPerOver);
  const o2 = formatOvers(i2.legalBalls, ctx.snapshot.ballsPerOver);
  const diff = Math.abs(i1.totalRuns - i2.totalRuns);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'COMPARE_TEAM_SCORES',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: 'CURRENT_MATCH',
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: o2,
    statisticLabel: 'Team innings comparison',
    language: ctx.structuredIntent.language,
    facts: {
      innings1: { teamName: t1.name, runs: i1.totalRuns, wickets: i1.wickets, overs: o1 },
      innings2: { teamName: t2.name, runs: i2.totalRuns, wickets: i2.wickets, overs: o2 },
      runsDifference: diff,
    },
    allowedNumbers: [
      i1.totalRuns,
      i1.wickets,
      Number(o1),
      i2.totalRuns,
      i2.wickets,
      Number(o2),
      diff,
    ],
    allowedEntities: [t1.name, t2.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function compareInningsAtOverTool(ctx: AskToolContext): VerifiedFactPayload {
  const targetOver = ctx.structuredIntent.over ?? 6;
  const inningsList = ctx.scope.cycleInnings;
  const inn1 = inningsList.find((i) => i.inningsNumber === 1);
  const inn2 = inningsList.find((i) => i.inningsNumber === 2);

  if (!inn1 || !inn2 || inn2.status === 'NOT_STARTED') {
    return buildNoDataFact(
      ctx,
      `Innings comparison at over ${targetOver}`,
      'Both innings have not yet reached comparison stage.',
      [targetOver],
    );
  }

  const ov1 = inn1.overs.find((o) => o.overNumber === targetOver && o.status === 'COMPLETED');
  const ov2 = inn2.overs.find((o) => o.overNumber === targetOver && o.status === 'COMPLETED');
  if (!ov1 || !ov2) {
    return buildNoDataFact(
      ctx,
      `Innings comparison at over ${targetOver}`,
      `Both teams have not yet completed over ${targetOver}.`,
      [targetOver],
    );
  }

  const b1 = inn1.balls.filter((b) => b.overNumber <= targetOver);
  const b2 = inn2.balls.filter((b) => b.overNumber <= targetOver);
  const last1 = b1[b1.length - 1];
  const last2 = b2[b2.length - 1];
  const r1 = last1?.inningsRunsAfter ?? 0;
  const w1 = last1?.inningsWicketsAfter ?? 0;
  const r2 = last2?.inningsRunsAfter ?? 0;
  const w2 = last2?.inningsWicketsAfter ?? 0;
  const t1 = ctx.teamById.get(inn1.battingTeamId)!;
  const t2 = ctx.teamById.get(inn2.battingTeamId)!;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'COMPARE_INNINGS_AT_OVER',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: 'CURRENT_MATCH',
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: `${targetOver}.0`,
    statisticLabel: `Innings comparison after ${targetOver} overs`,
    language: ctx.structuredIntent.language,
    facts: {
      targetOver,
      team1: { name: t1.name, runs: r1, wickets: w1 },
      team2: { name: t2.name, runs: r2, wickets: w2 },
      runsDifference: Math.abs(r1 - r2),
    },
    allowedNumbers: [targetOver, r1, w1, r2, w2, Math.abs(r1 - r2)],
    allowedEntities: [t1.name, t2.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function playerHeadToHeadTool(ctx: AskToolContext): VerifiedFactPayload {
  if (!ctx.resolvedPlayer || !ctx.resolvedSecondPlayer) {
    return {
      status: 'AMBIGUOUS',
      answerType: 'clarification',
      intent: 'PLAYER_HEAD_TO_HEAD',
      matchId: ctx.snapshot.matchId,
      cycle: ctx.snapshot.cycle?.cycleNumber ?? 1,
      snapshotSeq: ctx.snapshot.currentSeq,
      scope: ctx.scope.effectiveScope,
      scopeLabel: ctx.scope.scopeLabel,
      statisticLabel: 'Head-to-head matchup',
      language: ctx.structuredIntent.language,
      facts: {},
      allowedNumbers: [],
      allowedEntities: [],
      clarificationMessage:
        'Please specify both the batter and bowler to check head-to-head stats.',
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }

  const p1 = ctx.resolvedPlayer;
  const p2 = ctx.resolvedSecondPlayer;
  if (p1.teamId === p2.teamId) {
    return buildNoDataFact(
      ctx,
      'Head-to-head matchup',
      `${p1.name} and ${p2.name} play on the same team, so they cannot face each other.`,
    );
  }

  const allBalls = ctx.scope.cycleInnings.flatMap((i) => i.balls);
  const direct = allBalls.filter(
    (b) =>
      (b.strikerId === p1.id && b.bowlerId === p2.id) ||
      (b.strikerId === p2.id && b.bowlerId === p1.id),
  );

  if (direct.length === 0) {
    return buildNoDataFact(
      ctx,
      'Head-to-head matchup',
      `${p1.name} and ${p2.name} have not faced each other in this match.`,
    );
  }

  const firstBall = direct[0]!;
  const batter = firstBall.strikerId === p1.id ? p1 : p2;
  const bowler = firstBall.bowlerId === p2.id ? p2 : p1;

  const runsOffBat = direct.reduce((s, b) => s + b.runsOffBat, 0);
  const ballsFaced = direct.filter((b) => b.isLegal).length;
  const fours = direct.filter((b) => b.boundaryType === 'FOUR').length;
  const sixes = direct.filter((b) => b.boundaryType === 'SIX').length;
  const dismissals = direct.filter(
    (b) => b.isWicket && b.creditedToBowler && b.dismissedPlayerId === batter.id,
  ).length;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'PLAYER_HEAD_TO_HEAD',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Batter vs bowler head-to-head',
    language: ctx.structuredIntent.language,
    facts: {
      batterName: batter.name,
      bowlerName: bowler.name,
      runsOffBat,
      ballsFaced,
      fours,
      sixes,
      dismissals,
    },
    allowedNumbers: [runsOffBat, ballsFaced, fours, sixes, dismissals],
    allowedEntities: [batter.name, bowler.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}
