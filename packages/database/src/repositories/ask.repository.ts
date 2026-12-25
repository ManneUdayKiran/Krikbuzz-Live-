import { Prisma, type MatchResultType, type PlayerRole } from '@prisma/client';
import { prisma } from '../client.js';
import { toSafeSeqNumber } from '../utils/serialization.js';
import { runInTransaction, type DbClient } from '../utils/transaction.js';

export interface AskSnapshotTeam {
  id: string;
  name: string;
  shortName: string;
  countryCode: string;
  primaryColor: string;
  secondaryColor: string;
}

export interface AskSnapshotPlayer {
  id: string;
  teamId: string;
  name: string;
  shortName: string;
  role: PlayerRole;
  bowlingStyle: string;
  battingPosition: number;
  isCaptain: boolean;
  isWicketKeeper: boolean;
}

export interface AskSnapshotOver {
  id: string;
  inningsId: string;
  overNumber: number;
  status: string;
  bowlerId: string | null;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  totalDeliveries: number;
  startedAt: Date | null;
  completedAt: Date | null;
}

export interface AskSnapshotBall {
  id: string;
  seq: number;
  inningsId: string;
  overId: string;
  overNumber: number;
  deliveryNumber: number;
  legalBallNumber: number | null;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  dismissedPlayerId: string | null;
  fielderId: string | null;
  extraType: 'NONE' | 'WIDE' | 'NO_BALL' | 'BYE' | 'LEG_BYE';
  runsOffBat: number;
  wideRuns: number;
  noBallRuns: number;
  byeRuns: number;
  legByeRuns: number;
  totalRuns: number;
  isLegal: boolean;
  isFreeHit: boolean;
  completedRunningRuns: number;
  boundaryType: 'FOUR' | 'SIX' | null;
  matchPhase: 'POWERPLAY' | 'MIDDLE' | 'DEATH' | null;
  isWicket: boolean;
  wicketType: 'BOWLED' | 'CAUGHT' | 'LBW' | 'RUN_OUT' | 'STUMPED' | 'HIT_WICKET' | null;
  creditedToBowler: boolean;
  inningsRunsAfter: number;
  inningsWicketsAfter: number;
  inningsLegalBallsAfter: number;
  createdAt: Date;
}

export interface AskSnapshotInnings {
  id: string;
  inningsNumber: 1 | 2;
  battingTeamId: string;
  bowlingTeamId: string;
  status: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  totalDeliveries: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  target: number | null;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  freeHitPending: boolean;
  overs: AskSnapshotOver[];
  balls: AskSnapshotBall[];
}

export interface AskSnapshotCycle {
  id: string;
  cycleNumber: number;
  status: string;
  currentInningsNumber: number;
  firstBattingTeamId: string;
  winnerTeamId: string | null;
  resultType: MatchResultType | null;
  resultDescription: string | null;
  startSeq: number | null;
  endSeq: number | null;
  players: AskSnapshotPlayer[];
  innings: AskSnapshotInnings[];
}

export interface AskMatchSnapshot {
  matchId: string;
  title: string;
  format: string;
  status: string;
  oversPerInnings: number;
  ballsPerOver: number;
  currentSeq: number;
  updatedAt: Date;
  teamA: AskSnapshotTeam;
  teamB: AskSnapshotTeam;
  cycle: AskSnapshotCycle | null;
  previousCompletedCycle: {
    id: string;
    cycleNumber: number;
    winnerTeamId: string | null;
    resultType: MatchResultType | null;
    resultDescription: string | null;
  } | null;
}

export async function findMatchSnapshotSeq(
  matchId: string,
  client: DbClient = prisma,
): Promise<{ id: string; currentSeq: number; currentCycleId: string | null } | null> {
  const row = await client.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      currentSeq: true,
      currentCycleId: true,
    },
  });
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    currentSeq: toSafeSeqNumber(row.currentSeq),
    currentCycleId: row.currentCycleId,
  };
}

/**
 * Loads a consistent, point-in-time read-only snapshot of the target match cycle
 * (or most recent completed cycle for PREVIOUS_MATCH queries) using REPEATABLE READ isolation
 * and bounded `seq <= snapshotSeq` filtering. Never spans an external LLM call.
 */
export async function loadMatchAskSnapshot(
  params: {
    matchId: string;
    targetCycleScope: 'CURRENT_CYCLE' | 'PREVIOUS_CYCLE';
  },
  client: DbClient = prisma,
): Promise<AskMatchSnapshot | null> {
  return runInTransaction(
    async (tx) => {
      const match = await tx.match.findUnique({
        where: { id: params.matchId },
        include: {
          teamA: {
            select: {
              id: true,
              name: true,
              shortName: true,
              countryCode: true,
              primaryColor: true,
              secondaryColor: true,
            },
          },
          teamB: {
            select: {
              id: true,
              name: true,
              shortName: true,
              countryCode: true,
              primaryColor: true,
              secondaryColor: true,
            },
          },
        },
      });

      if (!match) {
        return null;
      }

      const snapshotSeq = match.currentSeq;
      const safeSnapshotSeq = toSafeSeqNumber(snapshotSeq);

      const previousCompleted = await tx.matchCycle.findFirst({
        where: {
          matchId: match.id,
          status: 'COMPLETED',
          ...(match.currentCycleId ? { id: { not: match.currentCycleId } } : {}),
        },
        orderBy: [{ cycleNumber: 'desc' }],
        select: {
          id: true,
          cycleNumber: true,
          winnerTeamId: true,
          resultType: true,
          resultDescription: true,
        },
      });

      let targetCycleRecord = null;
      if (params.targetCycleScope === 'PREVIOUS_CYCLE') {
        targetCycleRecord = await tx.matchCycle.findFirst({
          where: {
            matchId: match.id,
            status: 'COMPLETED',
            ...(match.currentCycleId ? { id: { not: match.currentCycleId } } : {}),
          },
          orderBy: [{ cycleNumber: 'desc' }],
        });
      } else {
        targetCycleRecord = match.currentCycleId
          ? await tx.matchCycle.findUnique({ where: { id: match.currentCycleId } })
          : await tx.matchCycle.findFirst({
              where: { matchId: match.id },
              orderBy: [{ cycleNumber: 'desc' }],
            });
      }

      if (!targetCycleRecord) {
        return {
          matchId: match.id,
          title: match.title,
          format: match.format,
          status: match.status,
          oversPerInnings: match.oversPerInnings,
          ballsPerOver: match.ballsPerOver,
          currentSeq: safeSnapshotSeq,
          updatedAt: match.updatedAt,
          teamA: match.teamA,
          teamB: match.teamB,
          cycle: null,
          previousCompletedCycle: previousCompleted,
        };
      }

      const [matchPlayers, inningsRows] = await Promise.all([
        tx.matchPlayer.findMany({
          where: { cycleId: targetCycleRecord.id },
          include: {
            player: {
              select: {
                id: true,
                teamId: true,
                name: true,
                shortName: true,
                role: true,
                bowlingStyle: true,
              },
            },
          },
          orderBy: [{ teamId: 'asc' }, { battingPosition: 'asc' }],
        }),
        tx.innings.findMany({
          where: { cycleId: targetCycleRecord.id },
          orderBy: [{ inningsNumber: 'asc' }],
        }),
      ]);

      const inningsIds = inningsRows.map((i) => i.id);
      const [oversRows, ballsRows] =
        inningsIds.length > 0
          ? await Promise.all([
              tx.over.findMany({
                where: { inningsId: { in: inningsIds } },
                orderBy: [{ inningsId: 'asc' }, { overNumber: 'asc' }],
              }),
              tx.ball.findMany({
                where: {
                  inningsId: { in: inningsIds },
                  seq: { lte: snapshotSeq },
                },
                orderBy: [{ seq: 'asc' }],
              }),
            ])
          : [[], []];

      const overNumberById = new Map<string, number>();
      const oversByInningsId = new Map<string, AskSnapshotOver[]>();
      for (const over of oversRows) {
        overNumberById.set(over.id, over.overNumber);
        const list = oversByInningsId.get(over.inningsId) ?? [];
        list.push({
          id: over.id,
          inningsId: over.inningsId,
          overNumber: over.overNumber,
          status: over.status,
          bowlerId: over.bowlerId,
          totalRuns: over.totalRuns,
          wickets: over.wickets,
          legalBalls: over.legalBalls,
          totalDeliveries: over.totalDeliveries,
          startedAt: over.startedAt,
          completedAt: over.completedAt,
        });
        oversByInningsId.set(over.inningsId, list);
      }

      const ballsByInningsId = new Map<string, AskSnapshotBall[]>();
      for (const ball of ballsRows) {
        const list = ballsByInningsId.get(ball.inningsId) ?? [];
        list.push({
          id: ball.id,
          seq: toSafeSeqNumber(ball.seq),
          inningsId: ball.inningsId,
          overId: ball.overId,
          overNumber: overNumberById.get(ball.overId) ?? 1,
          deliveryNumber: ball.deliveryNumber,
          legalBallNumber: ball.legalBallNumber,
          strikerId: ball.strikerId,
          nonStrikerId: ball.nonStrikerId,
          bowlerId: ball.bowlerId,
          dismissedPlayerId: ball.dismissedPlayerId,
          fielderId: ball.fielderId,
          extraType: ball.extraType,
          runsOffBat: ball.runsOffBat,
          wideRuns: ball.wideRuns,
          noBallRuns: ball.noBallRuns,
          byeRuns: ball.byeRuns,
          legByeRuns: ball.legByeRuns,
          totalRuns: ball.totalRuns,
          isLegal: ball.isLegal,
          isFreeHit: ball.isFreeHit,
          completedRunningRuns: ball.completedRunningRuns,
          boundaryType: (ball.boundaryType as 'FOUR' | 'SIX' | null) ?? null,
          matchPhase: (ball.matchPhase as 'POWERPLAY' | 'MIDDLE' | 'DEATH' | null) ?? null,
          isWicket: ball.isWicket,
          wicketType: ball.wicketType,
          creditedToBowler: ball.creditedToBowler,
          inningsRunsAfter: ball.inningsRunsAfter,
          inningsWicketsAfter: ball.inningsWicketsAfter,
          inningsLegalBallsAfter: ball.inningsLegalBallsAfter,
          createdAt: ball.createdAt,
        });
        ballsByInningsId.set(ball.inningsId, list);
      }

      const players: AskSnapshotPlayer[] = matchPlayers.map((mp) => ({
        id: mp.player.id,
        teamId: mp.player.teamId,
        name: mp.player.name,
        shortName: mp.player.shortName,
        role: mp.player.role,
        bowlingStyle: mp.player.bowlingStyle,
        battingPosition: mp.battingPosition,
        isCaptain: mp.isCaptain,
        isWicketKeeper: mp.isWicketKeeper,
      }));

      const innings: AskSnapshotInnings[] = inningsRows.map((inn) => ({
        id: inn.id,
        inningsNumber: inn.inningsNumber === 2 ? 2 : 1,
        battingTeamId: inn.battingTeamId,
        bowlingTeamId: inn.bowlingTeamId,
        status: inn.status,
        totalRuns: inn.totalRuns,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        totalDeliveries: inn.totalDeliveries,
        wides: inn.wides,
        noBalls: inn.noBalls,
        byes: inn.byes,
        legByes: inn.legByes,
        target: inn.target,
        strikerId: inn.strikerId,
        nonStrikerId: inn.nonStrikerId,
        currentBowlerId: inn.currentBowlerId,
        freeHitPending: inn.freeHitPending,
        overs: oversByInningsId.get(inn.id) ?? [],
        balls: ballsByInningsId.get(inn.id) ?? [],
      }));

      return {
        matchId: match.id,
        title: match.title,
        format: match.format,
        status: match.status,
        oversPerInnings: match.oversPerInnings,
        ballsPerOver: match.ballsPerOver,
        currentSeq: safeSnapshotSeq,
        updatedAt: match.updatedAt,
        teamA: match.teamA,
        teamB: match.teamB,
        cycle: {
          id: targetCycleRecord.id,
          cycleNumber: targetCycleRecord.cycleNumber,
          status: targetCycleRecord.status,
          currentInningsNumber: targetCycleRecord.currentInningsNumber,
          firstBattingTeamId: targetCycleRecord.firstBattingTeamId,
          winnerTeamId: targetCycleRecord.winnerTeamId,
          resultType: targetCycleRecord.resultType,
          resultDescription: targetCycleRecord.resultDescription,
          startSeq:
            targetCycleRecord.startSeq !== null
              ? toSafeSeqNumber(targetCycleRecord.startSeq)
              : null,
          endSeq:
            targetCycleRecord.endSeq !== null ? toSafeSeqNumber(targetCycleRecord.endSeq) : null,
          players,
          innings,
        },
        previousCompletedCycle: previousCompleted,
      };
    },
    client,
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );
}
