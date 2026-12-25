import { formatOvers } from '@krikbuzz/cricket-engine';
import type { AskSnapshotBall } from '@krikbuzz/database';
import type { VerifiedFactPayload } from '../ask.types.js';
import { buildNoDataFact, getActiveOversLabel, type AskToolContext } from './tool-helpers.js';

function formatDeliveryShortLabel(ball: AskSnapshotBall, playerNames: Map<string, string>): string {
  const bowler = playerNames.get(ball.bowlerId) ?? 'Bowler';
  const batter = playerNames.get(ball.strikerId) ?? 'Batter';
  if (ball.isWicket) {
    const dismissed = ball.dismissedPlayerId
      ? (playerNames.get(ball.dismissedPlayerId) ?? batter)
      : batter;
    return `Wicket (${dismissed}, ${ball.wicketType ?? 'OUT'}, ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}) off ${bowler}`;
  }
  if (ball.wideRuns > 0) {
    return `${bowler} to ${batter}, ${ball.wideRuns} wide${ball.wideRuns === 1 ? '' : 's'} (${ball.totalRuns} total run${ball.totalRuns === 1 ? '' : 's'})`;
  }
  if (ball.noBallRuns > 0) {
    return `${bowler} to ${batter}, no-ball + ${ball.runsOffBat} off bat (${ball.totalRuns} runs)`;
  }
  if (ball.boundaryType === 'SIX') {
    return `${bowler} to ${batter}, SIX (6 runs)`;
  }
  if (ball.boundaryType === 'FOUR') {
    return `${bowler} to ${batter}, FOUR (4 runs)`;
  }
  return `${bowler} to ${batter}, ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}`;
}

export function getLastBallTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn || inn.balls.length === 0) {
    return buildNoDataFact(ctx, 'Last delivery', 'No deliveries have been bowled yet.');
  }
  const lastBall = inn.balls[inn.balls.length - 1]!;
  const bowler = ctx.playerNameMap.get(lastBall.bowlerId) ?? 'Bowler';
  const batter = ctx.playerNameMap.get(lastBall.strikerId) ?? 'Batter';
  const oversStr = formatOvers(lastBall.inningsLegalBallsAfter, ctx.snapshot.ballsPerOver);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'LAST_BALL',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel: 'Last recorded delivery',
    language: ctx.structuredIntent.language,
    facts: {
      seq: lastBall.seq,
      overNumber: lastBall.overNumber,
      batsman: batter,
      bowler,
      runsOffBat: lastBall.runsOffBat,
      totalRuns: lastBall.totalRuns,
      isLegal: lastBall.isLegal,
      extraType: lastBall.extraType,
      isWicket: lastBall.isWicket,
      wicketType: lastBall.wicketType,
      boundaryType: lastBall.boundaryType,
      summary: formatDeliveryShortLabel(lastBall, ctx.playerNameMap),
      inningsScoreAfter: lastBall.inningsRunsAfter,
      inningsWicketsAfter: lastBall.inningsWicketsAfter,
      oversAfter: oversStr,
    },
    allowedNumbers: [
      lastBall.overNumber,
      lastBall.totalRuns,
      lastBall.runsOffBat,
      lastBall.inningsRunsAfter,
      lastBall.inningsWicketsAfter,
      Number(oversStr),
    ],
    allowedEntities: [batter, bowler],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getLastOverTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return buildNoDataFact(ctx, 'Last over', 'No active innings data recorded yet.');

  const completedOvers = inn.overs.filter((o) => o.status === 'COMPLETED');
  const lastOver = completedOvers[completedOvers.length - 1];
  if (!lastOver) {
    return buildNoDataFact(
      ctx,
      'Last completed over',
      'No over has been completed yet in this innings.',
    );
  }

  const team = ctx.teamById.get(inn.battingTeamId)!;
  const bowlerName = lastOver.bowlerId
    ? (ctx.playerNameMap.get(lastOver.bowlerId) ?? 'Bowler')
    : 'Bowler';

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'LAST_OVER',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: `${lastOver.overNumber}.0`,
    statisticLabel: 'Last completed over',
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      overNumber: lastOver.overNumber,
      runs: lastOver.totalRuns,
      wickets: lastOver.wickets,
      legalBalls: lastOver.legalBalls,
      bowlerName,
    },
    allowedNumbers: [lastOver.overNumber, lastOver.totalRuns, lastOver.wickets],
    allowedEntities: [team.name, bowlerName],
    contextUpdate: { over: lastOver.overNumber, innings: inn.inningsNumber },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getSpecificOverTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return buildNoDataFact(ctx, 'Over details', 'No innings data available.');

  const requestedOver = ctx.structuredIntent.over;
  if (requestedOver === null || requestedOver < 1 || requestedOver > ctx.snapshot.oversPerInnings) {
    return buildNoDataFact(
      ctx,
      'Specific over',
      `Please specify a valid over between 1 and ${ctx.snapshot.oversPerInnings}.`,
      [ctx.snapshot.oversPerInnings],
    );
  }

  const over = inn.overs.find((o) => o.overNumber === requestedOver);
  if (!over || over.totalDeliveries === 0 || over.status === 'UPCOMING') {
    const currentOvers = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
    return buildNoDataFact(
      ctx,
      `Over ${requestedOver}`,
      `Over ${requestedOver} has not started yet (${currentOvers} overs bowled so far).`,
      [requestedOver, Number(currentOvers)],
    );
  }

  const overBalls = inn.balls.filter((b) => b.overId === over.id);
  const runs = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
  const wickets = overBalls.filter((b) => b.isWicket).length;
  const bowlerName = over.bowlerId
    ? (ctx.playerNameMap.get(over.bowlerId) ?? 'Bowler')
    : overBalls[0]
      ? (ctx.playerNameMap.get(overBalls[0].bowlerId) ?? 'Bowler')
      : 'Bowler';

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'SPECIFIC_OVER',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: `Over ${requestedOver}`,
    language: ctx.structuredIntent.language,
    facts: {
      overNumber: requestedOver,
      status: over.status,
      runs,
      wickets,
      legalBalls: overBalls.filter((b) => b.isLegal).length,
      deliveries: overBalls.length,
      bowlerName,
    },
    allowedNumbers: [requestedOver, runs, wickets, overBalls.filter((b) => b.isLegal).length],
    allowedEntities: [bowlerName],
    contextUpdate: { over: requestedOver, innings: inn.inningsNumber },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getLastNBallsTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn || inn.balls.length === 0) {
    return buildNoDataFact(ctx, 'Recent deliveries', 'No deliveries have been bowled yet.');
  }
  const requestedCount = Math.min(60, Math.max(1, ctx.structuredIntent.count ?? 6));
  const slice = inn.balls.slice(-requestedCount);
  const runs = slice.reduce((s, b) => s + b.totalRuns, 0);
  const wickets = slice.filter((b) => b.isWicket).length;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'LAST_N_BALLS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: `Last ${slice.length} deliveries`,
    language: ctx.structuredIntent.language,
    facts: {
      requestedCount,
      actualCount: slice.length,
      runs,
      wickets,
      summaries: slice.map((b) => formatDeliveryShortLabel(b, ctx.playerNameMap)),
    },
    allowedNumbers: [requestedCount, slice.length, runs, wickets],
    allowedEntities: [],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getLastNOversTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return buildNoDataFact(ctx, 'Recent overs', 'No innings data available.');
  const requestedCount = Math.min(
    ctx.snapshot.oversPerInnings,
    Math.max(1, ctx.structuredIntent.count ?? 5),
  );
  const completedOvers = inn.overs.filter((o) => o.status === 'COMPLETED');
  if (completedOvers.length === 0) {
    return buildNoDataFact(
      ctx,
      `Last ${requestedCount} overs`,
      `No overs have been completed yet in this innings, so the last ${requestedCount} overs cannot be summarized.`,
      [requestedCount],
    );
  }

  const slice = completedOvers.slice(-requestedCount);
  const runs = slice.reduce((s, o) => s + o.totalRuns, 0);
  const wickets = slice.reduce((s, o) => s + o.wickets, 0);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'LAST_N_OVERS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: `Last ${slice.length} completed overs`,
    language: ctx.structuredIntent.language,
    facts: {
      requestedCount,
      actualCount: slice.length,
      fewerThanRequested: slice.length < requestedCount,
      runs,
      wickets,
      startOver: slice[0]!.overNumber,
      endOver: slice[slice.length - 1]!.overNumber,
    },
    allowedNumbers: [
      requestedCount,
      slice.length,
      runs,
      wickets,
      slice[0]!.overNumber,
      slice[slice.length - 1]!.overNumber,
    ],
    allowedEntities: [],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getOverExtremumTool(
  ctx: AskToolContext,
  kind: 'HIGHEST_SCORING_OVER' | 'LOWEST_SCORING_OVER',
): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return buildNoDataFact(ctx, kind, 'No innings data available.');

  const completedOvers = inn.overs.filter((o) => o.status === 'COMPLETED');
  if (completedOvers.length === 0) {
    return buildNoDataFact(
      ctx,
      kind,
      'No over has been completed yet, so completed over extremes are unavailable.',
    );
  }

  const targetRuns =
    kind === 'HIGHEST_SCORING_OVER'
      ? Math.max(...completedOvers.map((o) => o.totalRuns))
      : Math.min(...completedOvers.map((o) => o.totalRuns));
  const matchingOvers = completedOvers.filter((o) => o.totalRuns === targetRuns);
  const joint = matchingOvers.length > 1;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: kind,
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel:
      kind === 'HIGHEST_SCORING_OVER' ? 'Highest scoring over' : 'Lowest scoring over',
    language: ctx.structuredIntent.language,
    facts: {
      runs: targetRuns,
      overs: matchingOvers.map((o) => ({
        overNumber: o.overNumber,
        runs: o.totalRuns,
        wickets: o.wickets,
      })),
      joint,
    },
    allowedNumbers: [targetRuns, ...matchingOvers.flatMap((o) => [o.overNumber, o.wickets])],
    allowedEntities: [],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getScoreAfterOversTool(
  ctx: AskToolContext,
  isPowerplay: boolean,
): VerifiedFactPayload {
  if (ctx.scope.unavailableReason) {
    return buildNoDataFact(
      ctx,
      isPowerplay ? 'Powerplay score' : 'Score after overs',
      ctx.scope.unavailableReason,
    );
  }
  const inn = ctx.scope.selectedInnings;
  if (!inn) return buildNoDataFact(ctx, 'Score after overs', 'No innings data available.');

  const team = ctx.teamById.get(inn.battingTeamId)!;
  const targetOver = isPowerplay ? 6 : (ctx.structuredIntent.over ?? 10);

  if (targetOver < 1 || targetOver > ctx.snapshot.oversPerInnings) {
    return buildNoDataFact(
      ctx,
      'Score after overs',
      `Please choose an over number between 1 and ${ctx.snapshot.oversPerInnings}.`,
      [ctx.snapshot.oversPerInnings],
    );
  }

  const completedOversCount = inn.overs.filter((o) => o.status === 'COMPLETED').length;

  if (isPowerplay && completedOversCount < 6 && inn.balls.length > 0 && inn.status === 'LIVE') {
    const ppBalls = inn.balls.filter((b) => b.overNumber <= 6);
    const runs = ppBalls.reduce((s, b) => s + b.totalRuns, 0);
    const wickets = ppBalls.filter((b) => b.isWicket).length;
    const legalBalls = ppBalls.filter((b) => b.isLegal).length;
    const oversStr = formatOvers(legalBalls, ctx.snapshot.ballsPerOver);
    return {
      status: 'SUCCESS',
      answerType: 'verified',
      intent: 'POWERPLAY_SCORE',
      matchId: ctx.snapshot.matchId,
      cycle: ctx.snapshot.cycle!.cycleNumber,
      snapshotSeq: ctx.snapshot.currentSeq,
      scope: ctx.scope.effectiveScope,
      scopeLabel: ctx.scope.scopeLabel,
      oversLabel: oversStr,
      statisticLabel: 'Powerplay score (in progress)',
      language: ctx.structuredIntent.language,
      facts: {
        teamName: team.name,
        targetOver: 6,
        runs,
        wickets,
        overs: oversStr,
        isComplete: false,
      },
      allowedNumbers: [6, runs, wickets, Number(oversStr)],
      allowedEntities: [team.name],
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }

  const targetOverRecord = inn.overs.find((o) => o.overNumber === targetOver);
  const maxLegalNeeded = targetOver * ctx.snapshot.ballsPerOver;
  const inningsEndedEarly = inn.status === 'COMPLETED' && inn.legalBalls < maxLegalNeeded;

  if (!targetOverRecord || targetOverRecord.status !== 'COMPLETED') {
    if (inningsEndedEarly) {
      const oversStr = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
      return buildNoDataFact(
        ctx,
        isPowerplay ? 'Powerplay score' : `Score after ${targetOver} overs`,
        `${team.name}'s innings concluded at ${inn.totalRuns}/${inn.wickets} in ${oversStr} overs before over ${targetOver} completed.`,
        [inn.totalRuns, inn.wickets, Number(oversStr), targetOver],
      );
    }
    const currentOvers = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
    return buildNoDataFact(
      ctx,
      isPowerplay ? 'Powerplay score' : `Score after ${targetOver} overs`,
      `Only ${currentOvers} overs have been played, so the ${targetOver}-over score is not available yet.`,
      [Number(currentOvers), targetOver],
    );
  }

  // Strictly gather deliveries up through the completed targetOverRecord (never include over N+1 wides)
  const uptoTargetBalls = inn.balls.filter((b) => b.overNumber <= targetOver);
  const lastBall = uptoTargetBalls[uptoTargetBalls.length - 1];
  const runs = lastBall ? lastBall.inningsRunsAfter : 0;
  const wickets = lastBall ? lastBall.inningsWicketsAfter : 0;
  const oversStr = `${targetOver}.0`;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: isPowerplay ? 'POWERPLAY_SCORE' : 'SCORE_AFTER_OVERS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel: isPowerplay ? 'Powerplay score' : `Score after ${targetOver} overs`,
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      targetOver,
      runs,
      wickets,
      overs: oversStr,
      isComplete: true,
    },
    allowedNumbers: [targetOver, runs, wickets],
    allowedEntities: [team.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}
