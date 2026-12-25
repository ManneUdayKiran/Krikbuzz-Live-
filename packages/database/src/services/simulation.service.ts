import {
  applyDelivery,
  generateDeliveryOutcome,
  getMatchPhase,
  MAX_OVERS_PER_BOWLER_T20,
  selectNextBowler,
  type DeliveryOutcome,
  type DeliveryResult,
  type EnginePlayer,
  type MatchState,
  type RngFn,
} from '@krikbuzz/cricket-engine';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '../client.js';
import { toBallEventPayload, type BallEventPayload } from '../mappers/ball-event.mapper.js';
import { allocateNextSequence } from '../repositories/ball.repository.js';
import { toPrismaPredictionBucket, toSafeSeqNumber } from '../utils/serialization.js';
import { runInTransaction } from '../utils/transaction.js';

export class MatchNotFoundError extends Error {
  constructor(matchId: string) {
    super(`Match "${matchId}" was not found`);
    this.name = 'MatchNotFoundError';
  }
}

export class MatchStateCorruptedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MatchStateCorruptedError';
  }
}

export interface SimulateDeliveryParams {
  matchId: string;
  mode: 'scheduled' | 'manual';
  explicitOutcome?: DeliveryOutcome;
  rng?: RngFn;
  maxRetries?: number;
  client?: PrismaClient;
  beforeCommitTestHook?: (tx: Prisma.TransactionClient, seq: bigint) => Promise<void>;
}

export type SimulateDeliveryResult =
  | {
      status: 'skipped';
      reason: 'SIMULATION_DISABLED' | 'NOT_DUE';
      nextDeliveryAt: Date | null;
    }
  | {
      status: 'committed';
      matchId: string;
      cycleNumber: number;
      inningsNumber: number;
      overNumber: number;
      seq: bigint;
      ballEvent: BallEventPayload;
      engineResult: DeliveryResult;
      nextDeliveryAt: Date | null;
      transactionDurationMs: number;
      retryCount: number;
    };

interface LockedMatchRow {
  id: string;
  title: string;
  team_a_id: string;
  team_b_id: string;
  overs_per_innings: number;
  balls_per_over: number;
  current_seq: bigint;
  current_cycle_id: string | null;
  simulation_enabled: boolean;
  simulation_interval_ms: number;
  next_delivery_at: Date | null;
  db_now: Date;
}

function isRetryableTransactionError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
    return true;
  }
  if (error instanceof Error) {
    return /\b(40001|40P01)\b|could not serialize|deadlock detected/i.test(error.message);
  }
  return false;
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

function buildOutboxRows(params: {
  matchId: string;
  seqNum: number;
  cycleId: string;
  inningsId: string;
  overId: string;
  cycleNumber: number;
  inningsNumber: number;
  overNumber: number;
  ballId: string;
  ballEvent: BallEventPayload;
  engineResult: DeliveryResult;
}): Prisma.OutboxEventCreateManyInput[] {
  const {
    matchId,
    seqNum,
    cycleId,
    inningsId,
    overId,
    cycleNumber,
    inningsNumber,
    overNumber,
    ballId,
    ballEvent,
    engineResult,
  } = params;

  const events: Prisma.OutboxEventCreateManyInput[] = [
    {
      matchId,
      eventType: 'BALL_CREATED',
      aggregateId: ballId,
      idempotencyKey: `${matchId}:${seqNum}:BALL_CREATED`,
      seq: BigInt(seqNum),
      payload: ballEvent as unknown as Prisma.InputJsonValue,
    },
    {
      matchId,
      eventType: 'COMMENTARY_REQUESTED',
      aggregateId: ballId,
      idempotencyKey: `${matchId}:${seqNum}:COMMENTARY_REQUESTED`,
      seq: BigInt(seqNum),
      payload: {
        matchId,
        ballId,
        seq: seqNum,
      },
    },
  ];

  if (engineResult.ball.isWicket) {
    events.push({
      matchId,
      eventType: 'WICKET_NOTIFICATION_REQUESTED',
      aggregateId: ballId,
      idempotencyKey: `wicket:${ballId}:notification`,
      seq: BigInt(seqNum),
      payload: {
        matchId,
        ballId,
        cycleId,
        cycle: cycleNumber,
        inningsId,
        innings: inningsNumber,
        seq: seqNum,
        wicketType: engineResult.ball.wicketType,
        dismissedPlayer: ballEvent.dismissedPlayer,
        bowler: ballEvent.bowler,
        fielder: ballEvent.fielder,
        creditedToBowler: engineResult.ball.creditedToBowler,
        battingTeamId: engineResult.nextInnings.battingTeamId,
        battingTeam: engineResult.nextInnings.battingTeamName,
        bowlingTeamId: engineResult.nextInnings.bowlingTeamId,
        bowlingTeam: engineResult.nextInnings.bowlingTeamName,
        inningsCompleted: engineResult.inningsCompleted,
        score: {
          runs: ballEvent.score.runs,
          wickets: ballEvent.score.wickets,
          overs: ballEvent.score.overs,
          legalBalls: ballEvent.score.legalBalls,
          runRate: ballEvent.score.runRate,
        },
      },
    });
  }

  if (engineResult.overCompleted) {
    const scopeKey = `${matchId}:cycle-${cycleNumber}:innings-${inningsNumber}:over-${overNumber}`;
    events.push(
      {
        matchId,
        eventType: 'OVER_COMPLETED',
        aggregateId: scopeKey,
        idempotencyKey: `${scopeKey}:OVER_COMPLETED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          cycle: cycleNumber,
          innings: inningsNumber,
          over: overNumber,
          actualBucket: engineResult.actualBucket,
          runs: engineResult.nextOver.totalRuns,
        },
      },
      {
        matchId,
        eventType: 'PREDICTION_SCORING_REQUESTED',
        aggregateId: scopeKey,
        idempotencyKey: `${scopeKey}:PREDICTION_SCORING_REQUESTED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          cycleId,
          inningsId,
          overId,
          cycle: cycleNumber,
          innings: inningsNumber,
          over: overNumber,
          totalRuns: engineResult.nextOver.totalRuns,
          actualBucket: engineResult.actualBucket,
        },
      },
    );
  } else if (engineResult.overAbandoned) {
    const scopeKey = `${matchId}:cycle-${cycleNumber}:innings-${inningsNumber}:over-${overNumber}`;
    events.push(
      {
        matchId,
        eventType: 'OVER_ABANDONED',
        aggregateId: scopeKey,
        idempotencyKey: `${scopeKey}:OVER_ABANDONED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          cycle: cycleNumber,
          innings: inningsNumber,
          over: overNumber,
        },
      },
      {
        matchId,
        eventType: 'PREDICTION_VOID_REQUESTED',
        aggregateId: scopeKey,
        idempotencyKey: `${scopeKey}:PREDICTION_VOID_REQUESTED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          cycleId,
          inningsId,
          overId,
          cycle: cycleNumber,
          innings: inningsNumber,
          over: overNumber,
          reason: 'OVER_ABANDONED',
        },
      },
    );
  }

  if (engineResult.inningsCompleted) {
    const inningsKey = `${matchId}:cycle-${cycleNumber}:innings-${inningsNumber}`;
    events.push(
      {
        matchId,
        eventType: 'INNINGS_COMPLETED',
        aggregateId: inningsKey,
        idempotencyKey: `${inningsKey}:INNINGS_COMPLETED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          cycle: cycleNumber,
          innings: inningsNumber,
          runs: engineResult.nextInnings.totalRuns,
          wickets: engineResult.nextInnings.wickets,
        },
      },
      {
        matchId,
        eventType: 'PREDICTION_VOID_REQUESTED',
        aggregateId: inningsKey,
        idempotencyKey: `${inningsKey}:PREDICTION_VOID_REQUESTED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          cycleId,
          inningsId,
          cycle: cycleNumber,
          innings: inningsNumber,
          reason: 'INNINGS_ENDED_EARLY',
        },
      },
      {
        matchId,
        eventType: 'SUMMARY_REQUESTED',
        aggregateId: inningsKey,
        idempotencyKey: `${inningsKey}:SUMMARY_REQUESTED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          inningsId,
          cycleId,
          cycle: cycleNumber,
          innings: inningsNumber,
          runs: engineResult.nextInnings.totalRuns,
          wickets: engineResult.nextInnings.wickets,
          sourceSeq: seqNum,
        },
      },
    );
  }

  if (engineResult.matchCompleted && engineResult.matchResult) {
    const cycleKey = `${matchId}:cycle-${cycleNumber}`;
    events.push(
      {
        matchId,
        eventType: 'MATCH_COMPLETED',
        aggregateId: cycleKey,
        idempotencyKey: `${cycleKey}:MATCH_COMPLETED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          cycle: cycleNumber,
          resultType: engineResult.matchResult.resultType,
          resultDescription: engineResult.matchResult.resultDescription,
          winnerTeamId: engineResult.matchResult.winnerTeamId,
        },
      },
      {
        matchId,
        eventType: 'MATCH_STARTED',
        aggregateId: `${matchId}:cycle-${cycleNumber + 1}`,
        idempotencyKey: `${matchId}:cycle-${cycleNumber + 1}:MATCH_STARTED`,
        seq: BigInt(seqNum),
        payload: {
          matchId,
          cycle: cycleNumber + 1,
        },
      },
    );
  }

  return events;
}

export async function executeTransactionalDelivery(
  params: SimulateDeliveryParams,
): Promise<SimulateDeliveryResult> {
  const maxRetries = Math.max(1, params.maxRetries ?? 3);
  const client = params.client ?? prisma;
  const startedAtMs = Date.now();

  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    try {
      const outcome = await runInTransaction(
        async (tx): Promise<SimulateDeliveryResult> => {
          const lockedMatches = await tx.$queryRaw<LockedMatchRow[]>`
            SELECT
              id,
              title,
              team_a_id,
              team_b_id,
              overs_per_innings,
              balls_per_over,
              current_seq,
              current_cycle_id,
              simulation_enabled,
              simulation_interval_ms,
              next_delivery_at,
              NOW() AS db_now
            FROM matches
            WHERE id = ${params.matchId}
            FOR UPDATE
          `;

          const matchRow = lockedMatches[0];
          if (!matchRow) {
            throw new MatchNotFoundError(params.matchId);
          }

          if (params.mode === 'scheduled') {
            if (!matchRow.simulation_enabled) {
              return {
                status: 'skipped',
                reason: 'SIMULATION_DISABLED',
                nextDeliveryAt: matchRow.next_delivery_at,
              };
            }

            if (matchRow.next_delivery_at && matchRow.next_delivery_at > matchRow.db_now) {
              return {
                status: 'skipped',
                reason: 'NOT_DUE',
                nextDeliveryAt: matchRow.next_delivery_at,
              };
            }
          }

          if (!matchRow.current_cycle_id) {
            throw new MatchStateCorruptedError(
              `Match "${matchRow.id}" has no active currentCycleId`,
            );
          }

          const [teamA, teamB, currentCycle] = await Promise.all([
            tx.team.findUniqueOrThrow({ where: { id: matchRow.team_a_id } }),
            tx.team.findUniqueOrThrow({ where: { id: matchRow.team_b_id } }),
            tx.matchCycle.findUniqueOrThrow({ where: { id: matchRow.current_cycle_id } }),
          ]);

          if (currentCycle.status !== 'LIVE') {
            throw new MatchStateCorruptedError(
              `Current cycle ${currentCycle.id} is ${currentCycle.status}, expected LIVE`,
            );
          }

          const liveInnings = await tx.innings.findFirst({
            where: { cycleId: currentCycle.id, status: 'LIVE' },
          });
          if (!liveInnings) {
            throw new MatchStateCorruptedError(`Cycle ${currentCycle.id} has no LIVE innings`);
          }

          const currentOver =
            (await tx.over.findFirst({
              where: { inningsId: liveInnings.id, status: 'IN_PROGRESS' },
            })) ??
            (await tx.over.findFirst({
              where: { inningsId: liveInnings.id, status: 'UPCOMING' },
              orderBy: { overNumber: 'asc' },
            }));

          if (!currentOver) {
            throw new MatchStateCorruptedError(
              `Innings ${liveInnings.id} has no IN_PROGRESS or UPCOMING over`,
            );
          }

          await tx.$queryRaw`SELECT id FROM overs WHERE id = ${currentOver.id}::uuid FOR UPDATE`;

          const [matchPlayers, completedOvers, inningsWicketBalls, firstInnings] =
            await Promise.all([
              tx.matchPlayer.findMany({
                where: { cycleId: currentCycle.id },
                include: { player: true },
                orderBy: { battingPosition: 'asc' },
              }),
              tx.over.findMany({
                where: { inningsId: liveInnings.id, status: 'COMPLETED' },
                orderBy: { overNumber: 'asc' },
              }),
              tx.ball.findMany({
                where: { inningsId: liveInnings.id, isWicket: true },
                select: { dismissedPlayerId: true },
              }),
              liveInnings.inningsNumber === 2
                ? tx.innings.findUnique({
                    where: {
                      cycleId_inningsNumber: {
                        cycleId: currentCycle.id,
                        inningsNumber: 1,
                      },
                    },
                    select: { totalRuns: true },
                  })
                : Promise.resolve(null),
            ]);

          const battingXI = matchPlayers
            .filter((mp) => mp.teamId === liveInnings.battingTeamId)
            .map(toEnginePlayer);
          const bowlingXI = matchPlayers
            .filter((mp) => mp.teamId === liveInnings.bowlingTeamId)
            .map(toEnginePlayer);

          const bowlerOversCompleted: Record<string, number> = {};
          for (const over of completedOvers) {
            if (over.bowlerId) {
              bowlerOversCompleted[over.bowlerId] = (bowlerOversCompleted[over.bowlerId] ?? 0) + 1;
            }
          }
          const lastCompletedOver = completedOvers[completedOvers.length - 1];
          const dismissedPlayerIds = inningsWicketBalls
            .map((b) => b.dismissedPlayerId)
            .filter((id): id is string => Boolean(id));

          const battingTeam = liveInnings.battingTeamId === teamA.id ? teamA : teamB;
          const bowlingTeam = liveInnings.bowlingTeamId === teamA.id ? teamA : teamB;

          const matchState: MatchState = {
            matchId: matchRow.id,
            cycleNumber: currentCycle.cycleNumber,
            oversPerInnings: matchRow.overs_per_innings,
            ballsPerOver: matchRow.balls_per_over,
            maxOversPerBowler: MAX_OVERS_PER_BOWLER_T20,
            teamA: { id: teamA.id, name: teamA.name, shortName: teamA.shortName },
            teamB: { id: teamB.id, name: teamB.name, shortName: teamB.shortName },
            battingXI,
            bowlingXI,
            firstInningsRuns: firstInnings?.totalRuns ?? null,
            innings: {
              inningsNumber: liveInnings.inningsNumber as 1 | 2,
              battingTeamId: battingTeam.id,
              battingTeamName: battingTeam.name,
              bowlingTeamId: bowlingTeam.id,
              bowlingTeamName: bowlingTeam.name,
              status: liveInnings.status,
              totalRuns: liveInnings.totalRuns,
              wickets: liveInnings.wickets,
              legalBalls: liveInnings.legalBalls,
              totalDeliveries: liveInnings.totalDeliveries,
              wides: liveInnings.wides,
              noBalls: liveInnings.noBalls,
              byes: liveInnings.byes,
              legByes: liveInnings.legByes,
              target: liveInnings.target,
              strikerId: liveInnings.strikerId,
              nonStrikerId: liveInnings.nonStrikerId,
              currentBowlerId: liveInnings.currentBowlerId,
              nextBatterPosition: liveInnings.nextBatterPosition,
              freeHitPending: liveInnings.freeHitPending,
              dismissedPlayerIds,
              lastCompletedOverBowlerId: lastCompletedOver?.bowlerId ?? null,
              bowlerOversCompleted,
            },
            currentOver: {
              overNumber: currentOver.overNumber,
              status: currentOver.status,
              bowlerId: currentOver.bowlerId,
              totalRuns: currentOver.totalRuns,
              wickets: currentOver.wickets,
              legalBalls: currentOver.legalBalls,
              totalDeliveries: currentOver.totalDeliveries,
            },
          };

          const deliveryOutcome =
            params.explicitOutcome ?? generateDeliveryOutcome(matchState, params.rng);
          const engineResult = applyDelivery(matchState, deliveryOutcome);

          const seq = await allocateNextSequence(matchRow.id, tx);
          const seqNum = toSafeSeqNumber(seq);

          if (params.beforeCommitTestHook) {
            await params.beforeCommitTestHook(tx, seq);
          }

          const createdBall = await tx.ball.create({
            data: {
              matchId: matchRow.id,
              inningsId: liveInnings.id,
              overId: currentOver.id,
              seq,
              deliveryNumber: engineResult.ball.deliveryNumber,
              legalBallNumber: engineResult.ball.legalBallNumber,
              strikerId: engineResult.ball.strikerId,
              nonStrikerId: engineResult.ball.nonStrikerId,
              bowlerId: engineResult.ball.bowlerId,
              dismissedPlayerId: engineResult.ball.dismissedPlayerId,
              fielderId: engineResult.ball.fielderId,
              extraType: engineResult.ball.extraType,
              runsOffBat: engineResult.ball.runsOffBat,
              wideRuns: engineResult.ball.wideRuns,
              noBallRuns: engineResult.ball.noBallRuns,
              byeRuns: engineResult.ball.byeRuns,
              legByeRuns: engineResult.ball.legByeRuns,
              totalRuns: engineResult.ball.totalRuns,
              isLegal: engineResult.ball.isLegal,
              isFreeHit: engineResult.ball.isFreeHit,
              completedRunningRuns: engineResult.ball.completedRunningRuns,
              boundaryType: engineResult.ball.boundaryType,
              matchPhase: engineResult.ball.matchPhase,
              isWicket: engineResult.ball.isWicket,
              wicketType: engineResult.ball.wicketType,
              creditedToBowler: engineResult.ball.creditedToBowler,
              inningsRunsAfter: engineResult.ball.inningsRunsAfter,
              inningsWicketsAfter: engineResult.ball.inningsWicketsAfter,
              inningsLegalBallsAfter: engineResult.ball.inningsLegalBallsAfter,
              strikerAfterId: engineResult.ball.strikerAfterId,
              nonStrikerAfterId: engineResult.ball.nonStrikerAfterId,
              bowlerAfterId: engineResult.ball.bowlerAfterId,
              shotType: engineResult.ball.shotType,
              shotDirection: engineResult.ball.shotDirection,
              commentaryStatus: 'PENDING',
              occurredAt: matchRow.db_now,
            },
          });

          await tx.over.update({
            where: { id: currentOver.id },
            data: {
              status: engineResult.nextOver.status,
              bowlerId: engineResult.nextOver.bowlerId,
              totalRuns: engineResult.nextOver.totalRuns,
              wickets: engineResult.nextOver.wickets,
              legalBalls: engineResult.nextOver.legalBalls,
              totalDeliveries: engineResult.nextOver.totalDeliveries,
              startedAt: currentOver.startedAt ?? matchRow.db_now,
              completedAt:
                engineResult.overCompleted || engineResult.overAbandoned ? matchRow.db_now : null,
              actualBucket: engineResult.actualBucket
                ? toPrismaPredictionBucket(engineResult.actualBucket)
                : null,
            },
          });

          // Lock all submitted predictions on the first physical delivery of an over (including wides/no-balls).
          if (currentOver.status === 'UPCOMING') {
            await tx.prediction.updateMany({
              where: {
                overId: currentOver.id,
                status: 'SUBMITTED',
              },
              data: {
                status: 'LOCKED',
                lockedAt: matchRow.db_now,
              },
            });
          }

          await tx.innings.update({
            where: { id: liveInnings.id },
            data: {
              status: engineResult.nextInnings.status,
              totalRuns: engineResult.nextInnings.totalRuns,
              wickets: engineResult.nextInnings.wickets,
              legalBalls: engineResult.nextInnings.legalBalls,
              totalDeliveries: engineResult.nextInnings.totalDeliveries,
              wides: engineResult.nextInnings.wides,
              noBalls: engineResult.nextInnings.noBalls,
              byes: engineResult.nextInnings.byes,
              legByes: engineResult.nextInnings.legByes,
              strikerId: engineResult.nextInnings.strikerId,
              nonStrikerId: engineResult.nextInnings.nonStrikerId,
              currentBowlerId: engineResult.nextInnings.currentBowlerId,
              nextBatterPosition: engineResult.nextInnings.nextBatterPosition,
              freeHitPending: engineResult.nextInnings.freeHitPending,
              completedAt: engineResult.inningsCompleted ? matchRow.db_now : null,
            },
          });

          if (!currentCycle.startSeq) {
            await tx.matchCycle.update({
              where: { id: currentCycle.id },
              data: { startSeq: seq },
            });
          }

          if (engineResult.inningsCompleted && liveInnings.inningsNumber === 1) {
            await tx.over.updateMany({
              where: { inningsId: liveInnings.id, status: 'UPCOMING' },
              data: { status: 'ABANDONED' },
            });

            const innings2OpeningBowler = selectNextBowler({
              bowlingXI: battingXI,
              bowlerOversCompleted: {},
              lastOverBowlerId: null,
              nextOverNumber: 1,
              oversPerInnings: matchRow.overs_per_innings,
              maxOversPerBowler: MAX_OVERS_PER_BOWLER_T20,
              phase: getMatchPhase(0, matchRow.overs_per_innings, matchRow.balls_per_over),
            });

            const secondTeamStriker = bowlingXI[0];
            const secondTeamNonStriker = bowlingXI[1];
            if (!secondTeamStriker || !secondTeamNonStriker) {
              throw new MatchStateCorruptedError('Innings 2 batting XI lacks opening batters');
            }

            await tx.innings.update({
              where: {
                cycleId_inningsNumber: {
                  cycleId: currentCycle.id,
                  inningsNumber: 2,
                },
              },
              data: {
                status: 'LIVE',
                target: engineResult.nextInnings.totalRuns + 1,
                strikerId: secondTeamStriker.id,
                nonStrikerId: secondTeamNonStriker.id,
                currentBowlerId: innings2OpeningBowler,
                nextBatterPosition: 3,
                freeHitPending: false,
                startedAt: matchRow.db_now,
              },
            });

            await tx.matchCycle.update({
              where: { id: currentCycle.id },
              data: { currentInningsNumber: 2 },
            });
          }

          if (engineResult.matchCompleted && engineResult.matchResult) {
            await tx.over.updateMany({
              where: { inningsId: liveInnings.id, status: 'UPCOMING' },
              data: { status: 'ABANDONED' },
            });

            await tx.matchCycle.update({
              where: { id: currentCycle.id },
              data: {
                status: 'COMPLETED',
                winnerTeamId: engineResult.matchResult.winnerTeamId,
                resultType: engineResult.matchResult.resultType,
                resultDescription: engineResult.matchResult.resultDescription,
                endSeq: seq,
                endedAt: matchRow.db_now,
              },
            });

            // Immediately initialize the next MatchCycle without resetting Match.currentSeq
            const nextFirstBattingTeamId =
              currentCycle.firstBattingTeamId === teamA.id ? teamB.id : teamA.id;
            const nextFirstBowlingTeamId =
              nextFirstBattingTeamId === teamA.id ? teamB.id : teamA.id;

            const nextCycle = await tx.matchCycle.create({
              data: {
                matchId: matchRow.id,
                cycleNumber: currentCycle.cycleNumber + 1,
                status: 'LIVE',
                currentInningsNumber: 1,
                tossWinnerTeamId: nextFirstBattingTeamId,
                firstBattingTeamId: nextFirstBattingTeamId,
                startedAt: matchRow.db_now,
              },
            });

            const activePlayers = await tx.player.findMany({
              where: {
                teamId: { in: [teamA.id, teamB.id] },
                isActive: true,
              },
              orderBy: { defaultBattingPosition: 'asc' },
            });

            const teamABattingPlayers = activePlayers
              .filter((p) => p.teamId === teamA.id)
              .slice(0, 11);
            const teamBBattingPlayers = activePlayers
              .filter((p) => p.teamId === teamB.id)
              .slice(0, 11);

            await tx.matchPlayer.createMany({
              data: [
                ...teamABattingPlayers.map((p, idx) => ({
                  cycleId: nextCycle.id,
                  playerId: p.id,
                  teamId: teamA.id,
                  battingPosition: idx + 1,
                  isCaptain: idx === 0,
                  isWicketKeeper: p.role === 'WICKET_KEEPER',
                })),
                ...teamBBattingPlayers.map((p, idx) => ({
                  cycleId: nextCycle.id,
                  playerId: p.id,
                  teamId: teamB.id,
                  battingPosition: idx + 1,
                  isCaptain: idx === 0,
                  isWicketKeeper: p.role === 'WICKET_KEEPER',
                })),
              ],
            });

            const nextCyclePlayers = await tx.matchPlayer.findMany({
              where: { cycleId: nextCycle.id },
              include: { player: true },
              orderBy: { battingPosition: 'asc' },
            });

            const nextBatXI = nextCyclePlayers
              .filter((mp) => mp.teamId === nextFirstBattingTeamId)
              .map(toEnginePlayer);
            const nextBowlXI = nextCyclePlayers
              .filter((mp) => mp.teamId === nextFirstBowlingTeamId)
              .map(toEnginePlayer);

            const nextOpeningBowlerId = selectNextBowler({
              bowlingXI: nextBowlXI,
              bowlerOversCompleted: {},
              lastOverBowlerId: null,
              nextOverNumber: 1,
              oversPerInnings: matchRow.overs_per_innings,
              maxOversPerBowler: MAX_OVERS_PER_BOWLER_T20,
              phase: getMatchPhase(0, matchRow.overs_per_innings, matchRow.balls_per_over),
            });

            const nextInnings1 = await tx.innings.create({
              data: {
                matchId: matchRow.id,
                cycleId: nextCycle.id,
                inningsNumber: 1,
                battingTeamId: nextFirstBattingTeamId,
                bowlingTeamId: nextFirstBowlingTeamId,
                status: 'LIVE',
                strikerId: nextBatXI[0]!.id,
                nonStrikerId: nextBatXI[1]!.id,
                currentBowlerId: nextOpeningBowlerId,
                nextBatterPosition: 3,
                freeHitPending: false,
                startedAt: matchRow.db_now,
              },
            });

            const nextInnings2 = await tx.innings.create({
              data: {
                matchId: matchRow.id,
                cycleId: nextCycle.id,
                inningsNumber: 2,
                battingTeamId: nextFirstBowlingTeamId,
                bowlingTeamId: nextFirstBattingTeamId,
                status: 'NOT_STARTED',
                nextBatterPosition: 1,
              },
            });

            const overNumbers = Array.from(
              { length: matchRow.overs_per_innings },
              (_, idx) => idx + 1,
            );
            await tx.over.createMany({
              data: [
                ...overNumbers.map((overNumber) => ({
                  matchId: matchRow.id,
                  inningsId: nextInnings1.id,
                  overNumber,
                  status: 'UPCOMING' as const,
                })),
                ...overNumbers.map((overNumber) => ({
                  matchId: matchRow.id,
                  inningsId: nextInnings2.id,
                  overNumber,
                  status: 'UPCOMING' as const,
                })),
              ],
            });

            await tx.match.update({
              where: { id: matchRow.id },
              data: { currentCycleId: nextCycle.id },
            });
          }

          const allPlayersById = new Map<string, EnginePlayer>();
          for (const player of [...battingXI, ...bowlingXI]) {
            allPlayersById.set(player.id, player);
          }

          const ballEvent = toBallEventPayload(createdBall, {
            cycleNumber: currentCycle.cycleNumber,
            inningsNumber: liveInnings.inningsNumber,
            overNumber: currentOver.overNumber,
            ballsPerOver: matchRow.balls_per_over,
            batsmanName: allPlayersById.get(createdBall.strikerId)?.name ?? 'Unknown',
            nonStrikerName: allPlayersById.get(createdBall.nonStrikerId)?.name ?? 'Unknown',
            bowlerName: allPlayersById.get(createdBall.bowlerId)?.name ?? 'Unknown',
            dismissedPlayerName: createdBall.dismissedPlayerId
              ? (allPlayersById.get(createdBall.dismissedPlayerId)?.name ?? null)
              : null,
            fielderName: createdBall.fielderId
              ? (allPlayersById.get(createdBall.fielderId)?.name ?? null)
              : null,
          });

          const outboxRows = buildOutboxRows({
            matchId: matchRow.id,
            seqNum,
            cycleId: currentCycle.id,
            inningsId: liveInnings.id,
            overId: currentOver.id,
            cycleNumber: currentCycle.cycleNumber,
            inningsNumber: liveInnings.inningsNumber,
            overNumber: currentOver.overNumber,
            ballId: createdBall.id,
            ballEvent,
            engineResult,
          });

          await tx.outboxEvent.createMany({
            data: outboxRows,
            skipDuplicates: true,
          });

          const nextDeliveryAt =
            params.mode === 'scheduled'
              ? new Date(matchRow.db_now.getTime() + matchRow.simulation_interval_ms)
              : (matchRow.next_delivery_at ??
                new Date(matchRow.db_now.getTime() + matchRow.simulation_interval_ms));

          await tx.match.update({
            where: { id: matchRow.id },
            data: { nextDeliveryAt },
          });

          return {
            status: 'committed',
            matchId: matchRow.id,
            cycleNumber: currentCycle.cycleNumber,
            inningsNumber: liveInnings.inningsNumber,
            overNumber: currentOver.overNumber,
            seq,
            ballEvent,
            engineResult,
            nextDeliveryAt,
            transactionDurationMs: Date.now() - startedAtMs,
            retryCount: attempt,
          };
        },
        client,
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: 5_000,
          timeout: 15_000,
        },
      );

      return outcome;
    } catch (error) {
      if (attempt < maxRetries - 1 && isRetryableTransactionError(error)) {
        const backoffMs = 25 * (attempt + 1) + Math.floor(Math.random() * 25);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
        continue;
      }
      throw error;
    }
  }

  throw new Error('Exhausted transaction retries during delivery simulation');
}
