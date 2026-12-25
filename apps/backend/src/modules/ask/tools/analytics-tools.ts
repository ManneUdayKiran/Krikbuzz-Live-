import { formatOvers } from '@krikbuzz/cricket-engine';
import type { VerifiedFactPayload } from '../ask.types.js';
import {
  buildNoDataFact,
  computeInningsPartnership,
  getActiveOversLabel,
  getTargetInningsList,
  type AskToolContext,
} from './tool-helpers.js';

export function getCurrentPartnershipTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return buildNoDataFact(ctx, 'Current partnership', 'No active innings recorded yet.');

  const { currentPartnership } = computeInningsPartnership(inn, ctx.playerNameMap);
  if (!currentPartnership) {
    return buildNoDataFact(
      ctx,
      'Current partnership',
      'No active partnership is currently in progress.',
    );
  }

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'CURRENT_PARTNERSHIP',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Current partnership',
    language: ctx.structuredIntent.language,
    facts: {
      batter1Name: currentPartnership.batter1Name,
      batter1Runs: currentPartnership.batter1Runs,
      batter2Name: currentPartnership.batter2Name,
      batter2Runs: currentPartnership.batter2Runs,
      runs: currentPartnership.runs,
      legalBalls: currentPartnership.legalBalls,
      extras: currentPartnership.extras,
    },
    allowedNumbers: [
      currentPartnership.runs,
      currentPartnership.legalBalls,
      currentPartnership.batter1Runs,
      currentPartnership.batter2Runs,
    ],
    allowedEntities: [currentPartnership.batter1Name, currentPartnership.batter2Name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getBoundariesAnalyticsTool(
  ctx: AskToolContext,
  intent:
    | 'TOTAL_BOUNDARIES'
    | 'TOTAL_FOURS'
    | 'TOTAL_SIXES'
    | 'RUNS_FROM_BOUNDARIES'
    | 'BOUNDARY_RUN_PERCENTAGE',
): VerifiedFactPayload {
  if (ctx.scope.unavailableReason) {
    return buildNoDataFact(ctx, 'Boundaries', ctx.scope.unavailableReason);
  }
  const inningsList = getTargetInningsList(ctx);
  if (inningsList.length === 0) {
    return buildNoDataFact(ctx, 'Boundaries', 'No innings deliveries recorded yet.');
  }

  const balls = inningsList.flatMap((i) => i.balls);
  const totalRuns = inningsList.reduce((s, i) => s + i.totalRuns, 0);
  const fours = balls.filter((b) => b.boundaryType === 'FOUR').length;
  const sixes = balls.filter((b) => b.boundaryType === 'SIX').length;
  const totalBoundaries = fours + sixes;
  const boundaryRuns = fours * 4 + sixes * 6;

  if (intent === 'BOUNDARY_RUN_PERCENTAGE' && totalRuns === 0) {
    return buildNoDataFact(
      ctx,
      'Boundary run percentage',
      'Total runs are currently 0, so boundary percentage cannot be calculated.',
    );
  }

  const percentage = totalRuns > 0 ? Number(((boundaryRuns / totalRuns) * 100).toFixed(2)) : 0;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent,
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Boundary analytics',
    language: ctx.structuredIntent.language,
    facts: {
      fours,
      sixes,
      totalBoundaries,
      boundaryRuns,
      totalRuns,
      percentage,
    },
    allowedNumbers: [fours, sixes, totalBoundaries, boundaryRuns, totalRuns, percentage],
    allowedEntities: [ctx.snapshot.teamA.name, ctx.snapshot.teamB.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getExtrasOrDotAnalyticsTool(
  ctx: AskToolContext,
  intent:
    'TOTAL_DOT_BALLS' | 'TOTAL_WIDES' | 'TOTAL_NO_BALLS' | 'TOTAL_EXTRAS' | 'EXTRAS_BREAKDOWN',
): VerifiedFactPayload {
  if (ctx.scope.unavailableReason) {
    return buildNoDataFact(ctx, 'Extras analytics', ctx.scope.unavailableReason);
  }
  const inningsList = getTargetInningsList(ctx);
  if (inningsList.length === 0) {
    return buildNoDataFact(ctx, 'Extras analytics', 'No innings data recorded yet.');
  }

  const balls = inningsList.flatMap((i) => i.balls);
  const dotBalls = balls.filter(
    (b) => b.isLegal && b.runsOffBat + b.wideRuns + b.noBallRuns === 0,
  ).length;
  const wideDeliveries = balls.filter((b) => b.wideRuns > 0).length;
  const wideRuns = balls.reduce((s, b) => s + b.wideRuns, 0);
  const noBallDeliveries = balls.filter((b) => b.noBallRuns > 0).length;
  const noBallPenaltyRuns = balls.reduce((s, b) => s + b.noBallRuns, 0);
  const byeRuns = balls.reduce((s, b) => s + b.byeRuns, 0);
  const legByeRuns = balls.reduce((s, b) => s + b.legByeRuns, 0);
  const totalExtras = wideRuns + noBallPenaltyRuns + byeRuns + legByeRuns;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent,
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel:
      intent === 'TOTAL_DOT_BALLS'
        ? 'Total dot balls'
        : intent === 'TOTAL_WIDES'
          ? 'Wide deliveries & runs'
          : intent === 'TOTAL_NO_BALLS'
            ? 'No-ball deliveries & runs'
            : 'Extras breakdown',
    language: ctx.structuredIntent.language,
    facts: {
      dotBalls,
      wideDeliveries,
      wideRuns,
      noBallDeliveries,
      noBallPenaltyRuns,
      byeRuns,
      legByeRuns,
      totalExtras,
    },
    allowedNumbers: [
      dotBalls,
      wideDeliveries,
      wideRuns,
      noBallDeliveries,
      noBallPenaltyRuns,
      byeRuns,
      legByeRuns,
      totalExtras,
    ],
    allowedEntities: [ctx.snapshot.teamA.name, ctx.snapshot.teamB.name],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getFallOfWicketsTool(
  ctx: AskToolContext,
  specificWicketNumber: number | null,
): VerifiedFactPayload {
  if (ctx.scope.unavailableReason) {
    return buildNoDataFact(ctx, 'Fall of wickets', ctx.scope.unavailableReason);
  }
  const inn = ctx.scope.selectedInnings;
  if (!inn) return buildNoDataFact(ctx, 'Fall of wickets', 'No innings data recorded yet.');

  const team = ctx.teamById.get(inn.battingTeamId)!;
  const fowEntries = inn.balls
    .filter((b) => b.isWicket && b.dismissedPlayerId)
    .map((b) => ({
      wicketNumber: b.inningsWicketsAfter,
      score: b.inningsRunsAfter,
      overs: formatOvers(b.inningsLegalBallsAfter, ctx.snapshot.ballsPerOver),
      dismissedPlayer: ctx.playerNameMap.get(b.dismissedPlayerId!) ?? 'Unknown',
      bowler: ctx.playerNameMap.get(b.bowlerId) ?? 'Bowler',
      wicketType: b.wicketType,
    }));

  if (fowEntries.length === 0) {
    return buildNoDataFact(
      ctx,
      'Fall of wickets',
      `${team.name} have not lost any wickets in this innings yet.`,
    );
  }

  if (specificWicketNumber !== null) {
    const entry = fowEntries.find((f) => f.wicketNumber === specificWicketNumber);
    if (!entry) {
      return buildNoDataFact(
        ctx,
        `Wicket #${specificWicketNumber}`,
        `${team.name} have lost ${fowEntries.length} wicket${fowEntries.length === 1 ? '' : 's'} so far, so wicket #${specificWicketNumber} has not fallen.`,
        [fowEntries.length, specificWicketNumber],
      );
    }
    return {
      status: 'SUCCESS',
      answerType: 'verified',
      intent: 'SPECIFIC_WICKET',
      matchId: ctx.snapshot.matchId,
      cycle: ctx.snapshot.cycle!.cycleNumber,
      snapshotSeq: ctx.snapshot.currentSeq,
      scope: ctx.scope.effectiveScope,
      scopeLabel: ctx.scope.scopeLabel,
      oversLabel: entry.overs,
      statisticLabel: `Wicket #${specificWicketNumber}`,
      language: ctx.structuredIntent.language,
      facts: {
        teamName: team.name,
        entry,
      },
      allowedNumbers: [entry.wicketNumber, entry.score, Number(entry.overs)],
      allowedEntities: [team.name, entry.dismissedPlayer, entry.bowler],
      updatedAt: ctx.snapshot.updatedAt.toISOString(),
    };
  }

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'FALL_OF_WICKETS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: 'Fall of wickets',
    language: ctx.structuredIntent.language,
    facts: {
      teamName: team.name,
      entries: fowEntries,
    },
    allowedNumbers: fowEntries.flatMap((e) => [e.wicketNumber, e.score, Number(e.overs)]),
    allowedEntities: [team.name, ...fowEntries.map((e) => e.dismissedPlayer)],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}

export function getWicketsInLastNBallsTool(ctx: AskToolContext): VerifiedFactPayload {
  const inn = ctx.scope.selectedInnings;
  if (!inn || inn.balls.length === 0) {
    return buildNoDataFact(ctx, 'Recent wickets', 'No deliveries have been bowled yet.');
  }
  const n = Math.min(60, Math.max(1, ctx.structuredIntent.count ?? 12));
  const slice = inn.balls.slice(-n);
  const wickets = slice.filter((b) => b.isWicket).length;

  return {
    status: 'SUCCESS',
    answerType: 'verified',
    intent: 'WICKETS_LAST_N_BALLS',
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle!.cycleNumber,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel: `Wickets in last ${slice.length} deliveries`,
    language: ctx.structuredIntent.language,
    facts: {
      requestedCount: n,
      actualCount: slice.length,
      wickets,
    },
    allowedNumbers: [n, slice.length, wickets],
    allowedEntities: [],
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}
