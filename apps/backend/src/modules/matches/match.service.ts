import {
  buildInningsScorecard,
  calculateCurrentRunRate,
  calculateRequiredRunRate,
  computeBattingStats,
  computeBowlingStats,
  computePartnerships,
  formatOvers,
  getMatchPhase,
  type BallHistoryRecord,
  type EngineExtraType,
  type EnginePlayer,
  type EngineWicketType,
} from '@krikbuzz/cricket-engine';
import {
  executeTransactionalDelivery,
  MatchNotFoundError,
  prisma,
  runInTransaction,
  toApiMatchStatus,
  toApiPredictionBucket,
  toBallEventPayload,
  toSafeSeqNumber,
  type BallEventPayload,
  type Prisma,
  type PrismaClient,
} from '@krikbuzz/database';
import type { Ball } from '@prisma/client';
import { AppError } from '../../utils/AppError.js';
import type { CommentaryFilter } from './match.schemas.js';

function toBallHistoryRecord(ball: Ball, overNumber: number): BallHistoryRecord {
  return {
    seq: toSafeSeqNumber(ball.seq),
    overNumber,
    strikerId: ball.strikerId,
    nonStrikerId: ball.nonStrikerId,
    bowlerId: ball.bowlerId,
    dismissedPlayerId: ball.dismissedPlayerId,
    fielderId: ball.fielderId,
    extraType: ball.extraType as EngineExtraType,
    runsOffBat: ball.runsOffBat,
    wideRuns: ball.wideRuns,
    noBallRuns: ball.noBallRuns,
    byeRuns: ball.byeRuns,
    legByeRuns: ball.legByeRuns,
    totalRuns: ball.totalRuns,
    isLegal: ball.isLegal,
    boundaryType: (ball.boundaryType as 'FOUR' | 'SIX' | null) ?? null,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType as EngineWicketType | null,
    creditedToBowler: ball.creditedToBowler,
    inningsRunsAfter: ball.inningsRunsAfter,
    inningsWicketsAfter: ball.inningsWicketsAfter,
    inningsLegalBallsAfter: ball.inningsLegalBallsAfter,
  };
}

function toEnginePlayer(mp: {
  battingPosition: number;
  isCaptain: boolean;
  isWicketKeeper: boolean;
  player: {
    id: string;
    teamId: string;
    name: string;
    shortName: string;
    role: EnginePlayer['role'];
    bowlingStyle: string;
  };
}): EnginePlayer {
  return {
    id: mp.player.id,
    teamId: mp.player.teamId,
    name: mp.player.name,
    shortName: mp.player.shortName,
    role: mp.player.role,
    bowlingStyle: mp.player.bowlingStyle,
    battingPosition: mp.battingPosition,
    isCaptain: mp.isCaptain,
    isWicketKeeper: mp.isWicketKeeper,
  };
}

export class MatchService {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = prisma) {
    this.db = db;
  }

  public async listMatches() {
    const matches = await this.db.match.findMany({
      include: {
        teamA: {
          select: {
            id: true,
            name: true,
            shortName: true,
            primaryColor: true,
            secondaryColor: true,
          },
        },
        teamB: {
          select: {
            id: true,
            name: true,
            shortName: true,
            primaryColor: true,
            secondaryColor: true,
          },
        },
        currentCycle: {
          include: {
            innings: {
              orderBy: { inningsNumber: 'asc' },
            },
          },
        },
      },
      orderBy: [{ isDemo: 'desc' }, { createdAt: 'asc' }],
    });

    return {
      matches: matches.map((m) => {
        const activeInnings =
          m.currentCycle?.innings.find((i) => i.status === 'LIVE') ??
          m.currentCycle?.innings[m.currentCycle.innings.length - 1] ??
          null;

        const runs = activeInnings?.totalRuns ?? 0;
        const wickets = activeInnings?.wickets ?? 0;
        const legalBalls = activeInnings?.legalBalls ?? 0;

        return {
          id: m.id,
          title: m.title,
          status: toApiMatchStatus(m.status),
          format: m.format,
          cycle: m.currentCycle?.cycleNumber ?? null,
          innings: activeInnings?.inningsNumber ?? null,
          currentSeq: toSafeSeqNumber(m.currentSeq),
          teamA: {
            name: m.teamA.name,
            shortName: m.teamA.shortName,
          },
          teamB: {
            name: m.teamB.name,
            shortName: m.teamB.shortName,
          },
          score: {
            runs,
            wickets,
            overs: formatOvers(legalBalls, m.ballsPerOver),
            runRate: calculateCurrentRunRate(runs, legalBalls, m.ballsPerOver),
          },
        };
      }),
    };
  }

  public async getMatchSnapshot(matchId: string) {
    return runInTransaction(async (tx) => {
      const match = await tx.match.findUnique({
        where: { id: matchId },
        include: {
          teamA: true,
          teamB: true,
          currentCycle: true,
        },
      });

      if (!match) {
        throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
      }

      const cycle =
        match.currentCycle ??
        (await tx.matchCycle.findFirst({
          where: { matchId: match.id },
          orderBy: { cycleNumber: 'desc' },
        }));

      const latestCompletedCycle = await tx.matchCycle.findFirst({
        where: { matchId: match.id, status: 'COMPLETED' },
        orderBy: { cycleNumber: 'desc' },
        select: {
          cycleNumber: true,
          resultType: true,
          resultDescription: true,
          winnerTeamId: true,
          startSeq: true,
          endSeq: true,
          endedAt: true,
        },
      });

      if (!cycle) {
        return {
          id: match.id,
          title: match.title,
          format: match.format,
          status: toApiMatchStatus(match.status),
          cycle: null,
          innings: null,
          currentSeq: toSafeSeqNumber(match.currentSeq),
          battingTeam: null,
          bowlingTeam: null,
          score: { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 },
          target: null,
          remainingRuns: null,
          remainingBalls: null,
          requiredRunRate: null,
          matchPhase: 'POWERPLAY' as const,
          striker: null,
          nonStriker: null,
          bowler: null,
          partnership: null,
          freeHitPending: false,
          currentOver: null,
          nextPredictionOver: null,
          recentBalls: [] as BallEventPayload[],
          latestCompletedCycle: latestCompletedCycle
            ? {
                cycleNumber: latestCompletedCycle.cycleNumber,
                resultType: latestCompletedCycle.resultType,
                resultDescription: latestCompletedCycle.resultDescription,
                winnerTeamId: latestCompletedCycle.winnerTeamId,
              }
            : null,
        };
      }

      const innings =
        (await tx.innings.findFirst({
          where: { cycleId: cycle.id, status: 'LIVE' },
        })) ??
        (await tx.innings.findFirst({
          where: { cycleId: cycle.id },
          orderBy: { inningsNumber: 'desc' },
        }));

      const [overs, matchPlayers, recentBallRows] = await Promise.all([
        innings
          ? tx.over.findMany({
              where: { inningsId: innings.id },
              orderBy: { overNumber: 'asc' },
            })
          : Promise.resolve([]),
        tx.matchPlayer.findMany({
          where: { cycleId: cycle.id },
          include: { player: true },
        }),
        innings
          ? tx.ball.findMany({
              where: { inningsId: innings.id },
              include: {
                over: { select: { overNumber: true } },
              },
              orderBy: { seq: 'desc' },
              take: 6,
            })
          : Promise.resolve([]),
      ]);

      const playerById = new Map(matchPlayers.map((mp) => [mp.playerId, mp.player]));
      const playerNames = new Map(matchPlayers.map((mp) => [mp.playerId, mp.player.name]));

      const currentOver =
        overs.find((o) => o.status === 'IN_PROGRESS') ??
        overs.find((o) => o.status === 'UPCOMING') ??
        overs[overs.length - 1] ??
        null;

      const nextPredictionOver = overs.find((o) => o.status === 'UPCOMING') ?? null;

      const maxLegalBalls = match.oversPerInnings * match.ballsPerOver;
      const runs = innings?.totalRuns ?? 0;
      const wickets = innings?.wickets ?? 0;
      const legalBalls = innings?.legalBalls ?? 0;
      const target = innings?.target ?? null;

      const inningsBallsForPartnership = innings
        ? await tx.ball.findMany({
            where: { inningsId: innings.id },
            include: { over: { select: { overNumber: true } } },
            orderBy: { seq: 'asc' },
          })
        : [];

      const firstInnings =
        innings && innings.inningsNumber === 2
          ? await tx.innings.findUnique({
              where: {
                cycleId_inningsNumber: { cycleId: cycle.id, inningsNumber: 1 },
              },
            })
          : null;

      const firstInningsTeam = firstInnings
        ? firstInnings.battingTeamId === match.teamA.id
          ? match.teamA
          : match.teamB
        : null;

      const inningsHistoryRecords = innings
        ? inningsBallsForPartnership.map((b) => toBallHistoryRecord(b, b.over.overNumber))
        : [];

      const { currentPartnership } = innings
        ? computePartnerships(
            inningsHistoryRecords,
            playerNames,
            innings.strikerId,
            innings.nonStrikerId,
          )
        : { currentPartnership: null };

      const battingXI = innings
        ? matchPlayers.filter((mp) => mp.teamId === innings.battingTeamId).map(toEnginePlayer)
        : [];
      const bowlingXI = innings
        ? matchPlayers.filter((mp) => mp.teamId === innings.bowlingTeamId).map(toEnginePlayer)
        : [];

      const battingStatsList = innings
        ? computeBattingStats({
            battingXI,
            balls: inningsHistoryRecords,
            currentStrikerId: innings.strikerId,
            currentNonStrikerId: innings.nonStrikerId,
            playerNames,
          })
        : [];
      const bowlingStatsList = innings
        ? computeBowlingStats({
            bowlingXI,
            balls: inningsHistoryRecords,
            ballsPerOver: match.ballsPerOver,
          })
        : [];

      const currentOverDeliveries =
        innings && currentOver
          ? inningsBallsForPartnership
              .filter((b) => b.overId === currentOver.id)
              .map((ball) =>
                toBallEventPayload(ball, {
                  cycleNumber: cycle.cycleNumber,
                  inningsNumber: innings.inningsNumber,
                  overNumber: currentOver.overNumber,
                  ballsPerOver: match.ballsPerOver,
                  batsmanName: playerNames.get(ball.strikerId) ?? 'Unknown',
                  nonStrikerName: playerNames.get(ball.nonStrikerId) ?? 'Unknown',
                  bowlerName: playerNames.get(ball.bowlerId) ?? 'Unknown',
                  dismissedPlayerName: ball.dismissedPlayerId
                    ? (playerNames.get(ball.dismissedPlayerId) ?? null)
                    : null,
                  fielderName: ball.fielderId ? (playerNames.get(ball.fielderId) ?? null) : null,
                }),
              )
          : [];

      const battingTeam =
        innings?.battingTeamId === match.teamA.id
          ? match.teamA
          : innings?.battingTeamId === match.teamB.id
            ? match.teamB
            : null;
      const bowlingTeam =
        innings?.bowlingTeamId === match.teamA.id
          ? match.teamA
          : innings?.bowlingTeamId === match.teamB.id
            ? match.teamB
            : null;

      const recentBalls = [...recentBallRows].reverse().map((ball) =>
        toBallEventPayload(ball, {
          cycleNumber: cycle.cycleNumber,
          inningsNumber: innings?.inningsNumber ?? 1,
          overNumber: ball.over.overNumber,
          ballsPerOver: match.ballsPerOver,
          batsmanName: playerNames.get(ball.strikerId) ?? 'Unknown',
          nonStrikerName: playerNames.get(ball.nonStrikerId) ?? 'Unknown',
          bowlerName: playerNames.get(ball.bowlerId) ?? 'Unknown',
          dismissedPlayerName: ball.dismissedPlayerId
            ? (playerNames.get(ball.dismissedPlayerId) ?? null)
            : null,
          fielderName: ball.fielderId ? (playerNames.get(ball.fielderId) ?? null) : null,
        }),
      );

      const striker = innings?.strikerId ? playerById.get(innings.strikerId) : null;
      const nonStriker = innings?.nonStrikerId ? playerById.get(innings.nonStrikerId) : null;
      const bowler = innings?.currentBowlerId ? playerById.get(innings.currentBowlerId) : null;
      const strikerStats = striker
        ? (battingStatsList.find((b) => b.playerId === striker.id) ?? null)
        : null;
      const nonStrikerStats = nonStriker
        ? (battingStatsList.find((b) => b.playerId === nonStriker.id) ?? null)
        : null;
      const bowlerStats = bowler
        ? (bowlingStatsList.find((b) => b.playerId === bowler.id) ?? null)
        : null;

      return {
        id: match.id,
        title: match.title,
        format: match.format,
        isDemo: match.isDemo,
        oversPerInnings: match.oversPerInnings,
        ballsPerOver: match.ballsPerOver,
        status: toApiMatchStatus(match.status),
        cycle: cycle.cycleNumber,
        innings: innings?.inningsNumber ?? null,
        currentSeq: toSafeSeqNumber(match.currentSeq),
        teamA: {
          id: match.teamA.id,
          name: match.teamA.name,
          shortName: match.teamA.shortName,
          primaryColor: match.teamA.primaryColor,
          secondaryColor: match.teamA.secondaryColor,
        },
        teamB: {
          id: match.teamB.id,
          name: match.teamB.name,
          shortName: match.teamB.shortName,
          primaryColor: match.teamB.primaryColor,
          secondaryColor: match.teamB.secondaryColor,
        },
        battingTeam: battingTeam
          ? {
              id: battingTeam.id,
              name: battingTeam.name,
              shortName: battingTeam.shortName,
              primaryColor: battingTeam.primaryColor,
              secondaryColor: battingTeam.secondaryColor,
            }
          : null,
        bowlingTeam: bowlingTeam
          ? {
              id: bowlingTeam.id,
              name: bowlingTeam.name,
              shortName: bowlingTeam.shortName,
              primaryColor: bowlingTeam.primaryColor,
              secondaryColor: bowlingTeam.secondaryColor,
            }
          : null,
        firstInningsSummary:
          firstInnings && firstInningsTeam
            ? {
                teamId: firstInningsTeam.id,
                teamName: firstInningsTeam.name,
                teamShortName: firstInningsTeam.shortName,
                primaryColor: firstInningsTeam.primaryColor,
                runs: firstInnings.totalRuns,
                wickets: firstInnings.wickets,
                overs: formatOvers(firstInnings.legalBalls, match.ballsPerOver),
                legalBalls: firstInnings.legalBalls,
              }
            : null,
        score: {
          runs,
          wickets,
          legalBalls,
          overs: formatOvers(legalBalls, match.ballsPerOver),
          runRate: calculateCurrentRunRate(runs, legalBalls, match.ballsPerOver),
        },
        target,
        remainingRuns: target !== null ? Math.max(0, target - runs) : null,
        remainingBalls: innings ? Math.max(0, maxLegalBalls - legalBalls) : null,
        requiredRunRate: calculateRequiredRunRate(
          target,
          runs,
          legalBalls,
          maxLegalBalls,
          match.ballsPerOver,
        ),
        matchPhase: getMatchPhase(legalBalls, match.oversPerInnings, match.ballsPerOver),
        striker: striker
          ? { id: striker.id, name: striker.name, shortName: striker.shortName }
          : null,
        nonStriker: nonStriker
          ? { id: nonStriker.id, name: nonStriker.name, shortName: nonStriker.shortName }
          : null,
        bowler: bowler ? { id: bowler.id, name: bowler.name, shortName: bowler.shortName } : null,
        strikerStats,
        nonStrikerStats,
        bowlerStats,
        partnership: currentPartnership,
        freeHitPending: innings?.freeHitPending ?? false,
        currentOver: currentOver
          ? {
              id: currentOver.id,
              overNumber: currentOver.overNumber,
              status: currentOver.status,
              runs: currentOver.totalRuns,
              wickets: currentOver.wickets,
              legalBalls: currentOver.legalBalls,
              totalDeliveries: currentOver.totalDeliveries,
            }
          : null,
        currentOverDeliveries,
        nextPredictionOver: nextPredictionOver
          ? {
              overId: nextPredictionOver.id,
              overNumber: nextPredictionOver.overNumber,
              inningsNumber: innings?.inningsNumber ?? 1,
            }
          : null,
        recentBalls,
        latestCompletedCycle: latestCompletedCycle
          ? {
              cycleNumber: latestCompletedCycle.cycleNumber,
              resultType: latestCompletedCycle.resultType,
              resultDescription: latestCompletedCycle.resultDescription,
              winnerTeamId: latestCompletedCycle.winnerTeamId,
            }
          : null,
      };
    });
  }

  public async getReplayWatermark(
    matchId: string,
  ): Promise<{ watermark: bigint; ballsPerOver: number }> {
    const match = await this.db.match.findUnique({
      where: { id: matchId },
      select: { id: true, currentSeq: true, ballsPerOver: true },
    });
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
    }
    return { watermark: match.currentSeq, ballsPerOver: match.ballsPerOver };
  }

  public async getBallsBatchSince(params: {
    matchId: string;
    afterSeq: bigint;
    watermarkSeq: bigint;
    ballsPerOver: number;
    batchSize: number;
  }): Promise<{ events: BallEventPayload[]; lastSeq: bigint; hasMore: boolean }> {
    const rows = await this.db.ball.findMany({
      where: {
        matchId: params.matchId,
        seq: {
          gt: params.afterSeq,
          lte: params.watermarkSeq,
        },
      },
      include: {
        over: { select: { overNumber: true } },
        innings: {
          select: {
            inningsNumber: true,
            cycle: { select: { cycleNumber: true } },
          },
        },
        striker: { select: { name: true } },
        nonStriker: { select: { name: true } },
        bowler: { select: { name: true } },
        dismissedPlayer: { select: { name: true } },
        fielder: { select: { name: true } },
      },
      orderBy: { seq: 'asc' },
      take: params.batchSize,
    });

    const events = rows.map((row) =>
      toBallEventPayload(row, {
        cycleNumber: row.innings.cycle.cycleNumber,
        inningsNumber: row.innings.inningsNumber,
        overNumber: row.over.overNumber,
        ballsPerOver: params.ballsPerOver,
        batsmanName: row.striker.name,
        nonStrikerName: row.nonStriker.name,
        bowlerName: row.bowler.name,
        dismissedPlayerName: row.dismissedPlayer?.name ?? null,
        fielderName: row.fielder?.name ?? null,
      }),
    );

    const lastRow = rows[rows.length - 1];
    return {
      events,
      lastSeq: lastRow ? lastRow.seq : params.afterSeq,
      hasMore: rows.length === params.batchSize,
    };
  }

  public async getScorecard(matchId: string, cycleNumber?: number) {
    const match = await this.db.match.findUnique({
      where: { id: matchId },
      include: { teamA: true, teamB: true },
    });
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
    }

    const cycle = cycleNumber
      ? await this.db.matchCycle.findUnique({
          where: { matchId_cycleNumber: { matchId: match.id, cycleNumber } },
        })
      : match.currentCycleId
        ? await this.db.matchCycle.findUnique({ where: { id: match.currentCycleId } })
        : await this.db.matchCycle.findFirst({
            where: { matchId: match.id },
            orderBy: { cycleNumber: 'desc' },
          });

    if (!cycle) {
      throw new AppError(404, 'CYCLE_NOT_FOUND', 'Requested match cycle was not found');
    }

    const [inningsList, matchPlayers, cycleBalls] = await Promise.all([
      this.db.innings.findMany({
        where: { cycleId: cycle.id },
        orderBy: { inningsNumber: 'asc' },
      }),
      this.db.matchPlayer.findMany({
        where: { cycleId: cycle.id },
        include: { player: true },
        orderBy: { battingPosition: 'asc' },
      }),
      this.db.ball.findMany({
        where: {
          innings: { cycleId: cycle.id },
        },
        include: { over: { select: { overNumber: true } } },
        orderBy: { seq: 'asc' },
      }),
    ]);

    const scorecards = inningsList.map((inn) => {
      const battingTeam = inn.battingTeamId === match.teamA.id ? match.teamA : match.teamB;
      const battingXI = matchPlayers
        .filter((mp) => mp.teamId === inn.battingTeamId)
        .map(toEnginePlayer);
      const bowlingXI = matchPlayers
        .filter((mp) => mp.teamId === inn.bowlingTeamId)
        .map(toEnginePlayer);

      const innBalls = cycleBalls
        .filter((b) => b.inningsId === inn.id)
        .map((b) => toBallHistoryRecord(b, b.over.overNumber));

      const card = buildInningsScorecard({
        inningsNumber: inn.inningsNumber as 1 | 2,
        teamName: battingTeam.name,
        teamShortName: battingTeam.shortName,
        totalRuns: inn.totalRuns,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        wides: inn.wides,
        noBalls: inn.noBalls,
        byes: inn.byes,
        legByes: inn.legByes,
        battingXI,
        bowlingXI,
        currentStrikerId: inn.strikerId,
        currentNonStrikerId: inn.nonStrikerId,
        balls: innBalls,
        ballsPerOver: match.ballsPerOver,
      });

      const battedIds = new Set(card.batting.map((b) => b.playerId));
      const didNotBat = battingXI
        .filter((p) => !battedIds.has(p.id))
        .map((p) => ({
          playerId: p.id,
          name: p.name,
          shortName: p.shortName,
          battingPosition: p.battingPosition,
        }));

      return {
        ...card,
        status: inn.status,
        target: inn.target,
        primaryColor: battingTeam.primaryColor,
        didNotBat,
      };
    });

    return {
      matchId: match.id,
      cycle: cycle.cycleNumber,
      currentSeq: toSafeSeqNumber(match.currentSeq),
      result: cycle.resultDescription
        ? {
            type: cycle.resultType,
            description: cycle.resultDescription,
            winnerTeamId: cycle.winnerTeamId,
          }
        : null,
      innings: scorecards,
    };
  }

  public async getOvers(matchId: string, cycleNumber?: number, inningsNumber?: number) {
    const match = await this.db.match.findUnique({ where: { id: matchId } });
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
    }

    const cycle = cycleNumber
      ? await this.db.matchCycle.findUnique({
          where: { matchId_cycleNumber: { matchId: match.id, cycleNumber } },
        })
      : match.currentCycleId
        ? await this.db.matchCycle.findUnique({ where: { id: match.currentCycleId } })
        : await this.db.matchCycle.findFirst({
            where: { matchId: match.id },
            orderBy: { cycleNumber: 'desc' },
          });

    if (!cycle) {
      throw new AppError(404, 'CYCLE_NOT_FOUND', 'Requested match cycle was not found');
    }

    const innings = inningsNumber
      ? await this.db.innings.findUnique({
          where: { cycleId_inningsNumber: { cycleId: cycle.id, inningsNumber } },
        })
      : ((await this.db.innings.findFirst({ where: { cycleId: cycle.id, status: 'LIVE' } })) ??
        (await this.db.innings.findFirst({
          where: { cycleId: cycle.id },
          orderBy: { inningsNumber: 'desc' },
        })));

    if (!innings) {
      throw new AppError(404, 'INNINGS_NOT_FOUND', 'Requested innings was not found');
    }

    const overs = await this.db.over.findMany({
      where: { inningsId: innings.id },
      include: {
        bowler: { select: { id: true, name: true, shortName: true } },
        balls: {
          orderBy: { seq: 'asc' },
          select: {
            seq: true,
            totalRuns: true,
            runsOffBat: true,
            wideRuns: true,
            noBallRuns: true,
            byeRuns: true,
            legByeRuns: true,
            extraType: true,
            isLegal: true,
            isWicket: true,
            wicketType: true,
            boundaryType: true,
            deliveryNumber: true,
            legalBallNumber: true,
            completedRunningRuns: true,
          },
        },
      },
      orderBy: { overNumber: 'asc' },
    });

    return {
      matchId: match.id,
      cycle: cycle.cycleNumber,
      innings: innings.inningsNumber,
      overs: overs.map((o) => ({
        id: o.id,
        overNumber: o.overNumber,
        status: o.status,
        bowler: o.bowler,
        runs: o.totalRuns,
        wickets: o.wickets,
        legalDeliveries: o.legalBalls,
        physicalDeliveries: o.totalDeliveries,
        actualBucket: o.actualBucket ? toApiPredictionBucket(o.actualBucket) : null,
        balls: o.balls.map((b) => ({
          seq: toSafeSeqNumber(b.seq),
          runs: b.totalRuns,
          runsOffBat: b.runsOffBat,
          wideRuns: b.wideRuns,
          noBallRuns: b.noBallRuns,
          byeRuns: b.byeRuns,
          legByeRuns: b.legByeRuns,
          extraType: b.extraType,
          isLegal: b.isLegal,
          isWicket: b.isWicket,
          wicketType: b.wicketType,
          boundaryType: b.boundaryType,
          deliveryNumber: b.deliveryNumber,
          legalBallNumber: b.legalBallNumber,
          completedRunningRuns: b.completedRunningRuns,
        })),
      })),
    };
  }

  public async getInnings(matchId: string, cycleNumber?: number) {
    const match = await this.db.match.findUnique({
      where: { id: matchId },
      include: { teamA: true, teamB: true },
    });
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
    }

    const cycle = cycleNumber
      ? await this.db.matchCycle.findUnique({
          where: { matchId_cycleNumber: { matchId: match.id, cycleNumber } },
        })
      : match.currentCycleId
        ? await this.db.matchCycle.findUnique({ where: { id: match.currentCycleId } })
        : await this.db.matchCycle.findFirst({
            where: { matchId: match.id },
            orderBy: { cycleNumber: 'desc' },
          });

    if (!cycle) {
      throw new AppError(404, 'CYCLE_NOT_FOUND', 'Requested match cycle was not found');
    }

    const inningsList = await this.db.innings.findMany({
      where: { cycleId: cycle.id },
      orderBy: { inningsNumber: 'asc' },
    });

    return {
      matchId: match.id,
      cycle: cycle.cycleNumber,
      innings: inningsList.map((inn) => {
        const battingTeam = inn.battingTeamId === match.teamA.id ? match.teamA : match.teamB;
        const bowlingTeam = inn.bowlingTeamId === match.teamA.id ? match.teamA : match.teamB;
        return {
          id: inn.id,
          inningsNumber: inn.inningsNumber,
          status: inn.status,
          battingTeam: {
            id: battingTeam.id,
            name: battingTeam.name,
            shortName: battingTeam.shortName,
          },
          bowlingTeam: {
            id: bowlingTeam.id,
            name: bowlingTeam.name,
            shortName: bowlingTeam.shortName,
          },
          runs: inn.totalRuns,
          wickets: inn.wickets,
          overs: formatOvers(inn.legalBalls, match.ballsPerOver),
          legalBalls: inn.legalBalls,
          target: inn.target,
          completedAt: inn.completedAt ? inn.completedAt.toISOString() : null,
        };
      }),
    };
  }

  public async getCommentaryHistory(
    matchId: string,
    query: {
      before?: bigint | undefined;
      limit: number;
      filter: CommentaryFilter;
      cycle?: number | undefined;
      innings?: number | undefined;
    },
  ) {
    const match = await this.db.match.findUnique({ where: { id: matchId } });
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
    }

    const filterWhere: Prisma.BallWhereInput = {};
    switch (query.filter) {
      case 'boundaries':
        filterWhere.OR = [{ boundaryType: 'FOUR' }, { boundaryType: 'SIX' }];
        break;
      case 'fours':
        filterWhere.boundaryType = 'FOUR';
        break;
      case 'sixes':
        filterWhere.boundaryType = 'SIX';
        break;
      case 'wickets':
        filterWhere.isWicket = true;
        break;
      case 'extras':
        filterWhere.extraType = { not: 'NONE' };
        break;
      case 'all':
      default:
        break;
    }

    const inningsFilter: Prisma.InningsWhereInput = {};
    if (query.cycle !== undefined) {
      inningsFilter.cycle = { cycleNumber: query.cycle };
    }
    if (query.innings !== undefined) {
      inningsFilter.inningsNumber = query.innings;
    }

    const where: Prisma.BallWhereInput = {
      matchId: match.id,
      ...(query.before !== undefined ? { seq: { lt: query.before } } : {}),
      ...(Object.keys(inningsFilter).length > 0 ? { innings: inningsFilter } : {}),
      ...filterWhere,
    };

    const takePlusOne = query.limit + 1;
    const rows = await this.db.ball.findMany({
      where,
      include: {
        over: { select: { overNumber: true } },
        innings: {
          select: {
            inningsNumber: true,
            cycle: { select: { cycleNumber: true } },
          },
        },
        striker: { select: { name: true } },
        nonStriker: { select: { name: true } },
        bowler: { select: { name: true } },
        dismissedPlayer: { select: { name: true } },
        fielder: { select: { name: true } },
      },
      orderBy: { seq: 'desc' },
      take: takePlusOne,
    });

    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;

    const balls = pageRows.map((row) =>
      toBallEventPayload(row, {
        cycleNumber: row.innings.cycle.cycleNumber,
        inningsNumber: row.innings.inningsNumber,
        overNumber: row.over.overNumber,
        ballsPerOver: match.ballsPerOver,
        batsmanName: row.striker.name,
        nonStrikerName: row.nonStriker.name,
        bowlerName: row.bowler.name,
        dismissedPlayerName: row.dismissedPlayer?.name ?? null,
        fielderName: row.fielder?.name ?? null,
      }),
    );

    const oldest = balls[balls.length - 1];
    return {
      matchId: match.id,
      filter: query.filter,
      balls,
      nextBefore: hasMore && oldest ? oldest.seq : null,
      hasMore,
    };
  }

  public async getAnalytics(matchId: string, cycleNumber?: number) {
    const match = await this.db.match.findUnique({
      where: { id: matchId },
      include: { teamA: true, teamB: true },
    });
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
    }

    const cycle = cycleNumber
      ? await this.db.matchCycle.findUnique({
          where: { matchId_cycleNumber: { matchId: match.id, cycleNumber } },
        })
      : match.currentCycleId
        ? await this.db.matchCycle.findUnique({ where: { id: match.currentCycleId } })
        : await this.db.matchCycle.findFirst({
            where: { matchId: match.id },
            orderBy: { cycleNumber: 'desc' },
          });

    if (!cycle) {
      throw new AppError(404, 'CYCLE_NOT_FOUND', 'Requested match cycle was not found');
    }

    const inningsList = await this.db.innings.findMany({
      where: { cycleId: cycle.id },
      include: {
        overs: {
          where: { status: { in: ['IN_PROGRESS', 'COMPLETED', 'ABANDONED'] } },
          include: {
            bowler: { select: { name: true, shortName: true } },
            balls: {
              orderBy: { seq: 'asc' },
              select: {
                totalRuns: true,
                runsOffBat: true,
                wideRuns: true,
                noBallRuns: true,
                byeRuns: true,
                legByeRuns: true,
                extraType: true,
                isLegal: true,
                isWicket: true,
                boundaryType: true,
                inningsRunsAfter: true,
                inningsWicketsAfter: true,
                inningsLegalBallsAfter: true,
              },
            },
          },
          orderBy: { overNumber: 'asc' },
        },
      },
      orderBy: { inningsNumber: 'asc' },
    });

    const inningsAnalytics = inningsList.map((inn) => {
      const battingTeam = inn.battingTeamId === match.teamA.id ? match.teamA : match.teamB;

      let cumulativeRuns = 0;
      let cumulativeWickets = 0;
      const manhattan = inn.overs.map((over) => {
        cumulativeRuns += over.totalRuns;
        cumulativeWickets += over.wickets;
        return {
          overNumber: over.overNumber,
          status: over.status,
          runs: over.totalRuns,
          wickets: over.wickets,
          cumulativeRuns,
          cumulativeWickets,
          bowlerName: over.bowler?.name ?? null,
          bowlerShortName: over.bowler?.shortName ?? null,
          legalBalls: over.legalBalls,
        };
      });

      const worm: Array<{
        overNumber: number;
        label: string;
        runs: number;
        wickets: number;
        isPartial: boolean;
      }> = [{ overNumber: 0, label: '0', runs: 0, wickets: 0, isPartial: false }];

      for (const over of manhattan) {
        worm.push({
          overNumber: over.overNumber,
          label:
            over.status === 'IN_PROGRESS'
              ? `${over.overNumber - 1}.${over.legalBalls}`
              : String(over.overNumber),
          runs: over.cumulativeRuns,
          wickets: over.cumulativeWickets,
          isPartial: over.status === 'IN_PROGRESS',
        });
      }

      const dist = {
        dots: { balls: 0, runs: 0 },
        singles: { balls: 0, runs: 0 },
        doubles: { balls: 0, runs: 0 },
        triples: { balls: 0, runs: 0 },
        fours: { balls: 0, runs: 0 },
        sixes: { balls: 0, runs: 0 },
        extras: { balls: 0, runs: 0 },
      };

      for (const over of inn.overs) {
        for (const ball of over.balls) {
          if (ball.boundaryType === 'FOUR') {
            dist.fours.balls += 1;
            dist.fours.runs += ball.runsOffBat;
          } else if (ball.boundaryType === 'SIX') {
            dist.sixes.balls += 1;
            dist.sixes.runs += ball.runsOffBat;
          } else if (ball.extraType !== 'NONE') {
            dist.extras.balls += 1;
            dist.extras.runs += ball.totalRuns;
          } else if (ball.runsOffBat === 0) {
            dist.dots.balls += 1;
          } else if (ball.runsOffBat === 1) {
            dist.singles.balls += 1;
            dist.singles.runs += 1;
          } else if (ball.runsOffBat === 2) {
            dist.doubles.balls += 1;
            dist.doubles.runs += 2;
          } else if (ball.runsOffBat === 3) {
            dist.triples.balls += 1;
            dist.triples.runs += 3;
          }
        }
      }

      return {
        inningsNumber: inn.inningsNumber,
        status: inn.status,
        teamId: battingTeam.id,
        teamName: battingTeam.name,
        teamShortName: battingTeam.shortName,
        primaryColor: battingTeam.primaryColor,
        totalRuns: inn.totalRuns,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        overs: formatOvers(inn.legalBalls, match.ballsPerOver),
        extras: {
          wides: inn.wides,
          noBalls: inn.noBalls,
          byes: inn.byes,
          legByes: inn.legByes,
          total: inn.wides + inn.noBalls + inn.byes + inn.legByes,
        },
        manhattan,
        worm,
        scoringDistribution: [
          { key: 'dots', label: 'Dots (0)', ...dist.dots },
          { key: 'singles', label: '1s', ...dist.singles },
          { key: 'doubles', label: '2s', ...dist.doubles },
          { key: 'triples', label: '3s', ...dist.triples },
          { key: 'fours', label: '4s', ...dist.fours },
          { key: 'sixes', label: '6s', ...dist.sixes },
          { key: 'extras', label: 'Extras', ...dist.extras },
        ],
      };
    });

    return {
      matchId: match.id,
      cycle: cycle.cycleNumber,
      oversPerInnings: match.oversPerInnings,
      innings: inningsAnalytics,
    };
  }

  public async getMatchInfo(matchId: string, cycleNumber?: number) {
    const match = await this.db.match.findUnique({
      where: { id: matchId },
      include: { teamA: true, teamB: true },
    });
    if (!match) {
      throw new AppError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
    }

    const cycle = cycleNumber
      ? await this.db.matchCycle.findUnique({
          where: { matchId_cycleNumber: { matchId: match.id, cycleNumber } },
        })
      : match.currentCycleId
        ? await this.db.matchCycle.findUnique({ where: { id: match.currentCycleId } })
        : await this.db.matchCycle.findFirst({
            where: { matchId: match.id },
            orderBy: { cycleNumber: 'desc' },
          });

    const [matchPlayers, inningsList, recentCycles] = await Promise.all([
      cycle
        ? this.db.matchPlayer.findMany({
            where: { cycleId: cycle.id },
            include: { player: true },
            orderBy: [{ teamId: 'asc' }, { battingPosition: 'asc' }],
          })
        : Promise.resolve([]),
      cycle
        ? this.db.innings.findMany({
            where: { cycleId: cycle.id },
            orderBy: { inningsNumber: 'asc' },
          })
        : Promise.resolve([]),
      this.db.matchCycle.findMany({
        where: { matchId: match.id },
        orderBy: { cycleNumber: 'desc' },
        take: 10,
        select: {
          cycleNumber: true,
          status: true,
          resultType: true,
          resultDescription: true,
          winnerTeamId: true,
          startedAt: true,
          endedAt: true,
        },
      }),
    ]);

    const liveInnings =
      inningsList.find((i) => i.status === 'LIVE') ?? inningsList[inningsList.length - 1] ?? null;

    const mapRoster = (teamId: string) =>
      matchPlayers
        .filter((mp) => mp.teamId === teamId)
        .map((mp) => ({
          playerId: mp.playerId,
          name: mp.player.name,
          shortName: mp.player.shortName,
          role: mp.player.role,
          battingStyle: mp.player.battingStyle,
          bowlingStyle: mp.player.bowlingStyle,
          battingPosition: mp.battingPosition,
          isCaptain: mp.isCaptain,
          isWicketKeeper: mp.isWicketKeeper,
          isCurrentStriker: liveInnings?.strikerId === mp.playerId,
          isCurrentNonStriker: liveInnings?.nonStrikerId === mp.playerId,
          isCurrentBowler: liveInnings?.currentBowlerId === mp.playerId,
        }));

    return {
      id: match.id,
      title: match.title,
      format: match.format,
      isDemo: match.isDemo,
      status: toApiMatchStatus(match.status),
      oversPerInnings: match.oversPerInnings,
      ballsPerOver: match.ballsPerOver,
      currentCycleNumber: cycle?.cycleNumber ?? null,
      firstBattingTeamId: cycle?.firstBattingTeamId ?? null,
      tossWinnerTeamId: cycle?.tossWinnerTeamId ?? null,
      teamA: {
        id: match.teamA.id,
        name: match.teamA.name,
        shortName: match.teamA.shortName,
        primaryColor: match.teamA.primaryColor,
        secondaryColor: match.teamA.secondaryColor,
        players: mapRoster(match.teamA.id),
      },
      teamB: {
        id: match.teamB.id,
        name: match.teamB.name,
        shortName: match.teamB.shortName,
        primaryColor: match.teamB.primaryColor,
        secondaryColor: match.teamB.secondaryColor,
        players: mapRoster(match.teamB.id),
      },
      recentCycles: recentCycles.map((c) => ({
        cycleNumber: c.cycleNumber,
        status: c.status,
        resultType: c.resultType,
        resultDescription: c.resultDescription,
        winnerTeamId: c.winnerTeamId,
        startedAt: c.startedAt ? c.startedAt.toISOString() : null,
        endedAt: c.endedAt ? c.endedAt.toISOString() : null,
      })),
    };
  }

  public async simulateManualDelivery(matchId: string) {
    try {
      const outcome = await executeTransactionalDelivery({
        matchId,
        mode: 'manual',
        client: this.db,
      });

      if (outcome.status !== 'committed') {
        throw new AppError(409, 'SIMULATION_SKIPPED', 'Manual delivery was not committed');
      }

      return {
        ball: outcome.ballEvent,
        score: {
          runs: outcome.ballEvent.score.runs,
          wickets: outcome.ballEvent.score.wickets,
          overs: outcome.ballEvent.score.overs,
        },
      };
    } catch (error) {
      if (error instanceof MatchNotFoundError) {
        throw new AppError(404, 'MATCH_NOT_FOUND', error.message);
      }
      throw error;
    }
  }
}

export const matchService = new MatchService();
