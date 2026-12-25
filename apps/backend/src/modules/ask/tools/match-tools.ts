import {
  calculateCurrentRunRate,
  calculateRequiredRunRate,
  formatOvers,
  getMatchPhase,
} from '@krikbuzz/cricket-engine';
import type { VerifiedFactPayload } from '../ask.types.js';
import {
  aggregateCycleBattingStats,
  aggregateCycleBowlingStats,
  buildNoDataFact,
  getActiveOversLabel,
  type AskToolContext,
} from './tool-helpers.js';

function noActiveInningsFact(ctx: AskToolContext, label: string): VerifiedFactPayload {
  return buildNoDataFact(
    ctx,
    label,
    ctx.scope.unavailableReason ??
      'No active innings data has been recorded yet in this match cycle.',
  );
}

export function getCurrentScoreTool(ctx: AskToolContext): VerifiedFactPayload {
  if (ctx.scope.unavailableReason) {
    return buildNoDataFact(ctx, 'Team score', ctx.scope.unavailableReason);
  }
  const inn = ctx.scope.selectedInnings;
  if (!inn) return noActiveInningsFact(ctx, 'Current score');

  const team = ctx.teamById.get(inn.battingTeamId)!;
  const oversStr = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
  const crr = calculateCurrentRunRate(inn.totalRuns, inn.legalBalls, ctx.snapshot.ballsPerOver);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'CURRENT_SCORE',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel: 'Team score',
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      runs: inn.totalRuns,
      wickets: inn.wickets,
      overs: oversStr,
      legalBalls: inn.legalBalls,
      runRate: crr,
      inningsNumber: inn.inningsNumber,
    },
    allowedNumbers: [inn.totalRuns, inn.wickets, Number(oversStr), crr, inn.inningsNumber],
    allowedEntities: [team.name],
    contextUpdate: { teamId: team.id, teamName: team.name, innings: inn.inningsNumber },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getCurrentBattersTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn || (!inn.strikerId && !inn.nonStrikerId)) {
    return noActiveInningsFact(ctx, 'Current batters');
  }
  const battingStats = aggregateCycleBattingStats(ctx);
  const striker = inn.strikerId
    ? (battingStats.find((b) => b.playerId === inn.strikerId) ?? {
        playerId: inn.strikerId,
        name: ctx.playerNameMap.get(inn.strikerId) ?? 'Unknown',
        runs: 0,
        ballsFaced: 0,
      })
    : null;
  const nonStriker = inn.nonStrikerId
    ? (battingStats.find((b) => b.playerId === inn.nonStrikerId) ?? {
        playerId: inn.nonStrikerId,
        name: ctx.playerNameMap.get(inn.nonStrikerId) ?? 'Unknown',
        runs: 0,
        ballsFaced: 0,
      })
    : null;

  const allowedNumbers: number[] = [];
  const allowedEntities: string[] = [];
  if (striker) {
    allowedNumbers.push(striker.runs, striker.ballsFaced);
    allowedEntities.push(striker.name);
  }
  if (nonStriker) {
    allowedNumbers.push(nonStriker.runs, nonStriker.ballsFaced);
    allowedEntities.push(nonStriker.name);
  }

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'CURRENT_BATTERS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Current batters',
    language: ctx.structuredIntent.language,
    facts: { striker, nonStriker },
    allowedNumbers,
    allowedEntities,
    contextUpdate: striker
      ? {
          playerId: striker.playerId,
          playerName: striker.name,
          secondPlayerId: nonStriker?.playerId ?? null,
          secondPlayerName: nonStriker?.name ?? null,
          innings: inn.inningsNumber,
        }
      : undefined,
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getCurrentBowlerTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn || !inn.currentBowlerId) {
    return noActiveInningsFact(ctx, 'Current bowler');
  }
  const bowlingStats = aggregateCycleBowlingStats(ctx);
  const bowler = bowlingStats.find((b) => b.playerId === inn.currentBowlerId);
  const bowlerName = bowler?.name ?? ctx.playerNameMap.get(inn.currentBowlerId) ?? 'Unknown';
  const overs = bowler?.overs ?? '0.0';
  const runsConceded = bowler?.runsConceded ?? 0;
  const wickets = bowler?.wickets ?? 0;
  const economy = bowler?.economy ?? 0;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'CURRENT_BOWLER',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Current bowler',
    language: ctx.structuredIntent.language,
    facts: {
      playerId: inn.currentBowlerId,
      name: bowlerName,
      overs,
      runsConceded,
      wickets,
      economy,
    },
    allowedNumbers: [Number(overs), runsConceded, wickets, economy],
    allowedEntities: [bowlerName],
    contextUpdate: {
      playerId: inn.currentBowlerId,
      playerName: bowlerName,
      innings: inn.inningsNumber,
    },
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getCurrentRunRateTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return noActiveInningsFact(ctx, 'Current run rate');
  const team = ctx.teamById.get(inn.battingTeamId)!;
  const oversStr = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
  const crr = calculateCurrentRunRate(inn.totalRuns, inn.legalBalls, ctx.snapshot.ballsPerOver);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'CURRENT_RUN_RATE',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel: 'Current run rate',
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      runRate: crr,
      runs: inn.totalRuns,
      legalBalls: inn.legalBalls,
      overs: oversStr,
    },
    allowedNumbers: [crr, inn.totalRuns, Number(oversStr)],
    allowedEntities: [team.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getOversCompletedTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return noActiveInningsFact(ctx, 'Overs completed');
  const team = ctx.teamById.get(inn.battingTeamId)!;
  const oversStr = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
  const maxLegalBalls = ctx.snapshot.oversPerInnings * ctx.snapshot.ballsPerOver;
  const remainingBalls = Math.max(0, maxLegalBalls - inn.legalBalls);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'OVERS_COMPLETED',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel: 'Overs completed',
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      overs: oversStr,
      legalBalls: inn.legalBalls,
      remainingBalls,
      oversPerInnings: ctx.snapshot.oversPerInnings,
    },
    allowedNumbers: [
      Number(oversStr),
      inn.legalBalls,
      remainingBalls,
      ctx.snapshot.oversPerInnings,
    ],
    allowedEntities: [team.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getChaseMetricTool(
  ctx: AskToolContext,
  metric: 'TARGET' | 'RUNS_REQUIRED' | 'BALLS_REMAINING' | 'REQUIRED_RUN_RATE',
): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return noActiveInningsFact(ctx, 'Chase metric');

  const team = ctx.teamById.get(inn.battingTeamId)!;
  const maxLegalBalls = ctx.snapshot.oversPerInnings * ctx.snapshot.ballsPerOver;
  const remainingBalls = Math.max(0, maxLegalBalls - inn.legalBalls);
  const oversStr = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);

  if (metric === 'BALLS_REMAINING') {
    return {
      status: 'SUCCESS',
      answerType: 'verified',
      intent: 'BALLS_REMAINING',
      matchId: ctx.snapshot.matchId,
      cycle: ctx.snapshot.cycle!.cycleNumber,
      snapshotSeq: ctx.snapshot.currentSeq,
      scope: ctx.scope.effectiveScope,
      scopeLabel: ctx.scope.scopeLabel,
      oversLabel: oversStr,
      statisticLabel: 'Balls remaining',
      language: ctx.structuredIntent.language,
      facts: {
        teamName: team.name,
        remainingBalls,
        oversRemaining: formatOvers(remainingBalls, ctx.snapshot.ballsPerOver),
        legalBalls: inn.legalBalls,
        inningsNumber: inn.inningsNumber,
      },
      allowedNumbers: [remainingBalls, inn.inningsNumber],
      allowedEntities: [team.name],
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }

  if (inn.inningsNumber === 1 || inn.target === null) {
    return buildNoDataFact(
      ctx,
      metric,
      'The first innings is still in progress, so the chase target has not been set.',
    );
  }

  const remainingRuns = Math.max(0, inn.target - inn.totalRuns);
  const rrr = calculateRequiredRunRate(
    inn.target,
    inn.totalRuns,
    inn.legalBalls,
    maxLegalBalls,
    ctx.snapshot.ballsPerOver,
  );

  const allowedNumbers = [inn.target, remainingRuns, remainingBalls];
  if (rrr !== null) allowedNumbers.push(rrr);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: metric,
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel:
      metric === 'TARGET'
        ? 'Chase target'
        : metric === 'RUNS_REQUIRED'
          ? 'Runs required'
          : 'Required run rate',
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      target: inn.target,
      currentRuns: inn.totalRuns,
      remainingRuns,
      remainingBalls,
      requiredRunRate: rrr,
      inningsStatus: inn.status,
    },
    allowedNumbers,
    allowedEntities: [team.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getTeamOrPhaseInfoTool(
  ctx: AskToolContext,
  kind: 'BATTING_TEAM' | 'BOWLING_TEAM' | 'CURRENT_INNINGS' | 'MATCH_STATUS' | 'CURRENT_PHASE',
): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return noActiveInningsFact(ctx, kind);

  const battingTeam = ctx.teamById.get(inn.battingTeamId)!;
  const bowlingTeam = ctx.teamById.get(inn.bowlingTeamId)!;
  const oversStr = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
  const phase = getMatchPhase(inn.legalBalls, ctx.snapshot.ballsPerOver);

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: kind,
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel: kind,
    language: ctx.structuredIntent.language,
    facts: {
      battingTeam: battingTeam.name,
      bowlingTeam: bowlingTeam.name,
      inningsNumber: inn.inningsNumber,
      matchStatus: ctx.snapshot.cycle?.status ?? ctx.snapshot.status,
      cycleNumber: ctx.snapshot.cycle?.cycleNumber ?? 1,
      phase,
      overs: oversStr,
      runs: inn.totalRuns,
      wickets: inn.wickets,
    },
    allowedNumbers: [
      inn.inningsNumber,
      ctx.snapshot.cycle?.cycleNumber ?? 1,
      inn.totalRuns,
      inn.wickets,
      Number(oversStr),
    ],
    allowedEntities: [battingTeam.name, bowlingTeam.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getMatchResultTool(ctx: AskToolContext, isPrevious: boolean): VerifiedFactPayload {
  const previousCompleted = isPrevious ? ctx.snapshot.previousCompletedCycle : null;
  if (isPrevious && previousCompleted) {
    const winner = previousCompleted.winnerTeamId
      ? ctx.teamById.get(previousCompleted.winnerTeamId)
      : null;
    const desc =
      previousCompleted.resultDescription ??
      (winner ? `${winner.name} won` : 'Match tied / no result');

    return {
      status: 'SUCCESS',
      answerType: 'verified',
      intent: 'PREVIOUS_MATCH_RESULT',
      matchId: ctx.snapshot.matchId,
      cycle: previousCompleted.cycleNumber,
      snapshotSeq: ctx.snapshot.currentSeq,
      scope: 'PREVIOUS_MATCH',
      scopeLabel: `Previous match (Cycle #${previousCompleted.cycleNumber})`,
      statisticLabel: 'Previous match result',
      language: ctx.structuredIntent.language,
      facts: {
        cycleNumber: previousCompleted.cycleNumber,
        winnerName: winner?.name ?? null,
        resultType: previousCompleted.resultType,
        resultDescription: desc,
      },
      allowedNumbers: [
        previousCompleted.cycleNumber,
        ...(desc.match(/\b\d+\b/g) ?? []).map(Number),
      ],
      allowedEntities: [
        ctx.snapshot.teamA.name,
        ctx.snapshot.teamB.name,
        ...(winner ? [winner.name] : []),
      ],
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }

  const cycle = ctx.snapshot.cycle;
  if (!cycle) {
    return buildNoDataFact(
      ctx,
      isPrevious ? 'Previous match result' : 'Match result',
      isPrevious
        ? 'No previous completed match cycle has been recorded yet.'
        : 'No active match cycle is currently recorded.',
    );
  }

  if (cycle.status !== 'COMPLETED') {
    const activeInn = ctx.scope.selectedInnings;
    const overs = activeInn ? formatOvers(activeInn.legalBalls, ctx.snapshot.ballsPerOver) : '0.0';
    return buildNoDataFact(
      ctx,
      'Match result',
      `The current match is still in progress (${activeInn ? `${activeInn.totalRuns}/${activeInn.wickets} in ${overs} overs` : 'live'}). I cannot determine the winner before completion.`,
      activeInn ? [activeInn.totalRuns, activeInn.wickets, Number(overs)] : [],
    );
  }

  const winner = cycle.winnerTeamId ? ctx.teamById.get(cycle.winnerTeamId) : null;
  const desc =
    cycle.resultDescription ?? (winner ? `${winner.name} won` : 'Match tied / no result');

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: isPrevious ? 'PREVIOUS_MATCH_RESULT' : 'MATCH_RESULT',
    matchId: ctx.snapshot.matchId,
    cycle: cycle.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: isPrevious ? 'PREVIOUS_MATCH' : 'CURRENT_MATCH',
    scopeLabel: isPrevious
      ? `Previous match (Cycle #${cycle.cycleNumber})`
      : `Match #${cycle.cycleNumber}`,
    statisticLabel: isPrevious ? 'Previous match result' : 'Match result',
    language: ctx.structuredIntent.language,
    facts: {
      cycleNumber: cycle.cycleNumber,
      winnerName: winner?.name ?? null,
      resultType: cycle.resultType,
      resultDescription: desc,
    },
    allowedNumbers: [cycle.cycleNumber, ...(desc.match(/\b\d+\b/g) ?? []).map(Number)],
    allowedEntities: [
      ctx.snapshot.teamA.name,
      ctx.snapshot.teamB.name,
      ...(winner ? [winner.name] : []),
    ],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getProjectedScoreTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return noActiveInningsFact(ctx, 'Projected score');
  if (inn.legalBalls <= 0) {
    return buildNoDataFact(
      ctx,
      'Projected score',
      'No legal deliveries have been bowled yet in this innings, so a run-rate projection cannot be calculated.',
    );
  }

  const team = ctx.teamById.get(inn.battingTeamId)!;
  const maxLegalBalls = ctx.snapshot.oversPerInnings * ctx.snapshot.ballsPerOver;
  const crr = calculateCurrentRunRate(inn.totalRuns, inn.legalBalls, ctx.snapshot.ballsPerOver);
  const projectedScore = Math.round((inn.totalRuns * maxLegalBalls) / inn.legalBalls);
  const oversStr = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);

  return {
    status: 'SUCCESS',
    answerType: 'projection',
    intent: 'PROJECTED_SCORE_AT_CURRENT_RATE',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel: 'Projected score (constant-rate assumption)',
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      projectedScore,
      currentRuns: inn.totalRuns,
      legalBalls: inn.legalBalls,
      runRate: crr,
      oversPerInnings: ctx.snapshot.oversPerInnings,
    },
    allowedNumbers: [projectedScore, inn.totalRuns, crr, ctx.snapshot.oversPerInnings],
    allowedEntities: [team.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function verifyTeamScoreTool(ctx: AskToolContext): VerifiedFactPayload {
  if (ctx.scope.unavailableReason) {
    return buildNoDataFact(ctx, 'Team score verification', ctx.scope.unavailableReason);
  }
  const inn = ctx.scope.selectedInnings;
  if (!inn) return noActiveInningsFact(ctx, 'Team score verification');

  const threshold = ctx.structuredIntent.comparisonValue;
  if (threshold === null) {
    return getCurrentScoreTool(ctx);
  }

  const team = ctx.resolvedTeam ?? ctx.teamById.get(inn.battingTeamId)!;
  const oversStr = formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
  const operator = ctx.normalized.explicitClaimOperator;
  const verified =
    operator === 'gte'
      ? inn.totalRuns >= threshold
      : operator === 'lt'
        ? inn.totalRuns < threshold
        : inn.totalRuns === threshold;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'VERIFY_TEAM_SCORE',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: oversStr,
    statisticLabel: 'Team score verification',
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      actualRuns: inn.totalRuns,
      actualWickets: inn.wickets,
      overs: oversStr,
      claimedValue: threshold,
      operator,
      verified,
    },
    allowedNumbers: [inn.totalRuns, inn.wickets, Number(oversStr), threshold],
    allowedEntities: [team.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}
