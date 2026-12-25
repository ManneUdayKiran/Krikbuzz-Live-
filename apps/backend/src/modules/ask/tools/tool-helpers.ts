import {
  computeBattingStats,
  computeBowlingStats,
  computePartnerships,
  formatOvers,
  type BallHistoryRecord,
  type BatterStatLine,
  type BowlerStatLine,
  type EngineExtraType,
  type EnginePlayer,
  type EngineWicketType,
} from '@krikbuzz/cricket-engine';
import type {
  AskMatchSnapshot,
  AskSnapshotBall,
  AskSnapshotInnings,
  AskSnapshotPlayer,
  AskSnapshotTeam,
} from '@krikbuzz/database';
import type { AskStructuredIntent } from '@krikbuzz/shared';
import type { NormalizedQuestion, VerifiedFactPayload } from '../ask.types.js';
import type { ResolvedMatchScope } from '../entities/scope-resolver.js';

export interface AskToolContext {
  snapshot: AskMatchSnapshot;
  structuredIntent: AskStructuredIntent;
  normalized: NormalizedQuestion;
  scope: ResolvedMatchScope;
  resolvedPlayer: AskSnapshotPlayer | null;
  resolvedSecondPlayer: AskSnapshotPlayer | null;
  resolvedTeam: AskSnapshotTeam | null;
  playerNameMap: Map<string, string>;
  teamById: Map<string, AskSnapshotTeam>;
}

export function buildTeamMap(snapshot: AskMatchSnapshot): Map<string, AskSnapshotTeam> {
  return new Map<string, AskSnapshotTeam>([
    [snapshot.teamA.id, snapshot.teamA],
    [snapshot.teamB.id, snapshot.teamB],
  ]);
}

export function buildPlayerNameMap(players: AskSnapshotPlayer[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of players) {
    map.set(p.id, p.name);
  }
  return map;
}

export function toEnginePlayers(players: AskSnapshotPlayer[], teamId: string): EnginePlayer[] {
  return players
    .filter((p) => p.teamId === teamId)
    .map((p) => ({
      id: p.id,
      teamId: p.teamId,
      name: p.name,
      shortName: p.shortName,
      role: p.role,
      bowlingStyle: p.bowlingStyle,
      battingPosition: p.battingPosition,
      isCaptain: p.isCaptain,
      isWicketKeeper: p.isWicketKeeper,
    }));
}

export function toBallHistory(balls: AskSnapshotBall[]): BallHistoryRecord[] {
  return balls.map((b) => ({
    seq: b.seq,
    overNumber: b.overNumber,
    strikerId: b.strikerId,
    nonStrikerId: b.nonStrikerId,
    bowlerId: b.bowlerId,
    dismissedPlayerId: b.dismissedPlayerId,
    fielderId: b.fielderId,
    extraType: b.extraType as EngineExtraType,
    runsOffBat: b.runsOffBat,
    wideRuns: b.wideRuns,
    noBallRuns: b.noBallRuns,
    byeRuns: b.byeRuns,
    legByeRuns: b.legByeRuns,
    totalRuns: b.totalRuns,
    isLegal: b.isLegal,
    boundaryType: b.boundaryType,
    isWicket: b.isWicket,
    wicketType: b.wicketType as EngineWicketType | null,
    creditedToBowler: b.creditedToBowler,
    inningsRunsAfter: b.inningsRunsAfter,
    inningsWicketsAfter: b.inningsWicketsAfter,
    inningsLegalBallsAfter: b.inningsLegalBallsAfter,
  }));
}

export function getTargetInningsList(ctx: AskToolContext): AskSnapshotInnings[] {
  if (
    ctx.scope.effectiveScope === 'FIRST_INNINGS' ||
    ctx.scope.effectiveScope === 'SECOND_INNINGS' ||
    ctx.scope.effectiveScope === 'CURRENT_INNINGS' ||
    ctx.scope.effectiveScope === 'SPECIFIC_OVER'
  ) {
    return ctx.scope.selectedInnings ? [ctx.scope.selectedInnings] : [];
  }
  return ctx.scope.cycleInnings.filter((i) => i.status !== 'NOT_STARTED' || i.balls.length > 0);
}

export function aggregateCycleBattingStats(ctx: AskToolContext): BatterStatLine[] {
  const inningsList = getTargetInningsList(ctx);
  const players = ctx.snapshot.cycle?.players ?? [];
  const merged = new Map<string, BatterStatLine>();

  for (const inn of inningsList) {
    const battingXI = toEnginePlayers(players, inn.battingTeamId);
    const stats = computeBattingStats({
      battingXI,
      balls: toBallHistory(inn.balls),
      currentStrikerId: inn.status === 'LIVE' ? inn.strikerId : null,
      currentNonStrikerId: inn.status === 'LIVE' ? inn.nonStrikerId : null,
      playerNames: ctx.playerNameMap,
    });

    for (const s of stats) {
      const existing = merged.get(s.playerId);
      if (!existing) {
        merged.set(s.playerId, { ...s });
      } else {
        existing.runs += s.runs;
        existing.ballsFaced += s.ballsFaced;
        existing.fours += s.fours;
        existing.sixes += s.sixes;
        existing.isDismissed = existing.isDismissed || s.isDismissed;
        existing.isStriker = existing.isStriker || s.isStriker;
        existing.isNonStriker = existing.isNonStriker || s.isNonStriker;
        existing.dismissalType = s.dismissalType ?? existing.dismissalType;
        existing.dismissalDescription = s.dismissalDescription ?? existing.dismissalDescription;
        existing.strikeRate =
          existing.ballsFaced > 0
            ? Number(((existing.runs * 100) / existing.ballsFaced).toFixed(2))
            : 0;
      }
    }
  }

  return Array.from(merged.values());
}

export function aggregateCycleBowlingStats(ctx: AskToolContext): BowlerStatLine[] {
  const inningsList = getTargetInningsList(ctx);
  const players = ctx.snapshot.cycle?.players ?? [];
  const merged = new Map<string, BowlerStatLine>();

  for (const inn of inningsList) {
    const bowlingXI = toEnginePlayers(players, inn.bowlingTeamId);
    const stats = computeBowlingStats({
      bowlingXI,
      balls: toBallHistory(inn.balls),
      ballsPerOver: ctx.snapshot.ballsPerOver,
    });

    for (const s of stats) {
      const existing = merged.get(s.playerId);
      if (!existing) {
        merged.set(s.playerId, { ...s });
      } else {
        existing.legalBalls += s.legalBalls;
        existing.maidens += s.maidens;
        existing.runsConceded += s.runsConceded;
        existing.wickets += s.wickets;
        existing.wides += s.wides;
        existing.noBalls += s.noBalls;
        existing.dotBalls += s.dotBalls;
        existing.overs = formatOvers(existing.legalBalls, ctx.snapshot.ballsPerOver);
        existing.economy =
          existing.legalBalls > 0
            ? Number(
                ((existing.runsConceded * ctx.snapshot.ballsPerOver) / existing.legalBalls).toFixed(
                  2,
                ),
              )
            : 0;
      }
    }
  }

  return Array.from(merged.values());
}

export function computeInningsPartnership(
  inn: AskSnapshotInnings,
  playerNameMap: Map<string, string>,
) {
  return computePartnerships(
    toBallHistory(inn.balls),
    playerNameMap,
    inn.strikerId,
    inn.nonStrikerId,
  );
}

export function getActiveOversLabel(ctx: AskToolContext): string | undefined {
  const inn = ctx.scope.selectedInnings;
  if (!inn) return undefined;
  return formatOvers(inn.legalBalls, ctx.snapshot.ballsPerOver);
}

export function buildNoDataFact(
  ctx: AskToolContext,
  statisticLabel: string,
  noDataMessage: string,
  extraAllowedNumbers: number[] = [],
): VerifiedFactPayload {
  return {
    status: 'NO_DATA',
    answerType: 'no_data',
    intent: ctx.structuredIntent.intent,
    matchId: ctx.snapshot.matchId,
    cycle: ctx.snapshot.cycle?.cycleNumber ?? 0,
    snapshotSeq: ctx.snapshot.currentSeq,
    scope: ctx.scope.effectiveScope,
    scopeLabel: ctx.scope.scopeLabel,
    oversLabel: getActiveOversLabel(ctx),
    statisticLabel,
    language: ctx.structuredIntent.language,
    facts: {},
    allowedNumbers: [ctx.snapshot.cycle?.cycleNumber ?? 0, 1, 2, ...extraAllowedNumbers],
    allowedEntities: [ctx.snapshot.teamA.name, ctx.snapshot.teamB.name],
    noDataMessage,
    updatedAt: ctx.snapshot.updatedAt.toISOString(),
  };
}
