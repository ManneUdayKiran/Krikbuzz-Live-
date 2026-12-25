import {
  calculatePredictionPoints,
  computePersonalPredictionStats,
  getPredictionBucket,
  resolvePredictionEligibility,
  validatePredictionTarget,
  type PredictionEligibilityInput,
} from '@krikbuzz/cricket-engine';
import {
  PREDICTION_BUCKETS,
  type LeaderboardScope,
  type PersonalPredictionStatsResponse,
  type PredictionAvailabilityResponse,
  type PredictionBucket,
  type PredictionRecordView,
  type PredictionStatus,
  type PublicLeaderboardEntry,
} from '@krikbuzz/shared';
import { Prisma, type Prediction } from '@prisma/client';
import { prisma } from '../client.js';
import type {
  GetLeaderboardOptions,
  LeaderboardEntry,
  PredictionWithUser,
} from '../types/index.js';
import {
  toApiPredictionBucket,
  toApiPredictionStatus,
  toPrismaPredictionBucket,
  toPrismaPredictionStatus,
  toSafeSeqNumber,
} from '../utils/serialization.js';
import { runInTransaction, type DbClient } from '../utils/transaction.js';

export type PredictionDomainErrorCode =
  | 'MATCH_NOT_FOUND'
  | 'PREDICTION_ALREADY_EXISTS'
  | 'PREDICTION_LOCKED'
  | 'PREDICTION_NOT_AVAILABLE'
  | 'INNINGS_COMPLETED'
  | 'MATCH_CYCLE_CHANGED'
  | 'OVER_ABANDONED'
  | 'INVALID_INNINGS_NUMBER'
  | 'INVALID_OVER_NUMBER';

export class PredictionDomainError extends Error {
  public readonly statusCode: number;
  public readonly code: PredictionDomainErrorCode;

  constructor(statusCode: number, code: PredictionDomainErrorCode, message: string) {
    super(message);
    this.name = 'PredictionDomainError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface RawLeaderboardRow {
  user_id: string;
  display_name: string;
  total_points: bigint | number;
  correct_predictions: bigint | number;
  adjacent_predictions: bigint | number;
  total_scored_predictions: bigint | number;
  rank: bigint | number;
}

interface LockedMatchForPredictionRow {
  id: string;
  status: 'SCHEDULED' | 'LIVE' | 'COMPLETED';
  overs_per_innings: number;
  balls_per_over: number;
  current_seq: bigint;
  current_cycle_id: string | null;
}

export async function findPredictionForUserAndOver(
  userId: string,
  overId: string,
  client: DbClient = prisma,
): Promise<Prediction | null> {
  return client.prediction.findUnique({
    where: {
      userId_overId: {
        userId,
        overId,
      },
    },
  });
}

export async function findPredictionsForOver(
  overId: string,
  client: DbClient = prisma,
): Promise<PredictionWithUser[]> {
  return client.prediction.findMany({
    where: { overId },
    include: {
      user: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: [{ createdAt: 'asc' }],
  });
}

async function resolveTargetCycle(
  matchId: string,
  cycleNumber: number | undefined,
  client: DbClient,
): Promise<{ id: string; cycleNumber: number } | null> {
  if (cycleNumber !== undefined) {
    const cycle = await client.matchCycle.findUnique({
      where: {
        matchId_cycleNumber: { matchId, cycleNumber },
      },
      select: { id: true, cycleNumber: true },
    });
    return cycle;
  }

  const match = await client.match.findUnique({
    where: { id: matchId },
    select: {
      currentCycle: {
        select: { id: true, cycleNumber: true },
      },
    },
  });

  if (match?.currentCycle) {
    return match.currentCycle;
  }

  const latest = await client.matchCycle.findFirst({
    where: { matchId },
    orderBy: [{ cycleNumber: 'desc' }],
    select: { id: true, cycleNumber: true },
  });

  return latest;
}

async function resolveTargetCycleId(matchId: string, client: DbClient): Promise<string | null> {
  const resolved = await resolveTargetCycle(matchId, undefined, client);
  return resolved?.id ?? null;
}

function buildEligibilityInput(params: {
  matchStatus: 'SCHEDULED' | 'LIVE' | 'COMPLETED';
  oversPerInnings: number;
  ballsPerOver: number;
  cycle: {
    status: 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
    cycleNumber: number;
  } | null;
  innings: {
    status: 'NOT_STARTED' | 'LIVE' | 'COMPLETED';
    inningsNumber: number;
  } | null;
  overs: Array<{
    id: string;
    overNumber: number;
    status: 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
    startedAt: Date | null;
    totalDeliveries: number;
    legalBalls: number;
  }>;
}): PredictionEligibilityInput {
  return {
    matchStatus: params.matchStatus,
    cycleStatus: params.cycle?.status ?? null,
    cycleNumber: params.cycle?.cycleNumber ?? null,
    inningsStatus: params.innings?.status ?? null,
    inningsNumber: params.innings?.inningsNumber ?? null,
    oversPerInnings: params.oversPerInnings,
    ballsPerOver: params.ballsPerOver,
    overs: params.overs,
  };
}

export async function getAvailablePredictionForMatch(
  matchId: string,
  client: DbClient = prisma,
): Promise<PredictionAvailabilityResponse> {
  const match = await client.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      status: true,
      oversPerInnings: true,
      ballsPerOver: true,
      currentSeq: true,
      currentCycle: true,
    },
  });

  if (!match) {
    throw new PredictionDomainError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
  }

  const cycle =
    match.currentCycle ??
    (await client.matchCycle.findFirst({
      where: { matchId },
      orderBy: { cycleNumber: 'desc' },
    }));

  if (!cycle) {
    return {
      matchId: match.id,
      cycle: null,
      innings: null,
      currentOver: null,
      currentOverRemainingLegalBalls: null,
      availableOver: null,
      battingTeam: null,
      isOpen: false,
      currentSeq: toSafeSeqNumber(match.currentSeq),
      buckets: PREDICTION_BUCKETS,
      reason: 'CYCLE_NOT_LIVE',
    };
  }

  const liveInnings =
    (await client.innings.findFirst({
      where: { cycleId: cycle.id, status: 'LIVE' },
      include: { battingTeam: { select: { name: true } } },
    })) ??
    (await client.innings.findFirst({
      where: { cycleId: cycle.id },
      orderBy: { inningsNumber: 'desc' },
      include: { battingTeam: { select: { name: true } } },
    }));

  const overs = liveInnings
    ? await client.over.findMany({
        where: { inningsId: liveInnings.id },
        select: {
          id: true,
          overNumber: true,
          status: true,
          startedAt: true,
          totalDeliveries: true,
          legalBalls: true,
        },
        orderBy: { overNumber: 'asc' },
      })
    : [];

  const eligibility = resolvePredictionEligibility(
    buildEligibilityInput({
      matchStatus: match.status,
      oversPerInnings: match.oversPerInnings,
      ballsPerOver: match.ballsPerOver,
      cycle,
      innings: liveInnings,
      overs,
    }),
  );

  return {
    matchId: match.id,
    cycle: eligibility.cycleNumber,
    innings: eligibility.inningsNumber,
    currentOver: eligibility.currentOver,
    currentOverRemainingLegalBalls: eligibility.currentOverRemainingLegalBalls,
    availableOver: eligibility.availableOver,
    battingTeam: liveInnings?.battingTeam.name ?? null,
    isOpen: eligibility.isOpen,
    currentSeq: toSafeSeqNumber(match.currentSeq),
    buckets: PREDICTION_BUCKETS,
    ...(eligibility.reason ? { reason: eligibility.reason } : {}),
  };
}

export interface SubmitPredictionParams {
  userId: string;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  bucket: PredictionBucket;
  expectedCycle?: number | undefined;
  client?: DbClient;
  beforeInsertTestHook?: (tx: Prisma.TransactionClient, overId: string) => Promise<void>;
}

/**
 * Transaction-safe prediction submission coordinating locks in strict `matches -> overs` order
 * with the cricket simulation engine (`matches FOR SHARE` allows concurrent prediction submissions
 * while strictly serializing against the simulator's `matches FOR UPDATE` + `overs FOR UPDATE`).
 */
export async function submitOverPredictionTransactional(
  params: SubmitPredictionParams,
): Promise<PredictionRecordView> {
  const client = params.client ?? prisma;

  return runInTransaction(
    async (tx) => {
      const matchRows = await tx.$queryRaw<LockedMatchForPredictionRow[]>`
        SELECT
          id,
          status,
          overs_per_innings,
          balls_per_over,
          current_seq,
          current_cycle_id
        FROM matches
        WHERE id = ${params.matchId}
        FOR SHARE
      `;

      const match = matchRows[0];
      if (!match) {
        throw new PredictionDomainError(
          404,
          'MATCH_NOT_FOUND',
          `Match "${params.matchId}" was not found`,
        );
      }

      if (!match.current_cycle_id) {
        throw new PredictionDomainError(
          409,
          'PREDICTION_NOT_AVAILABLE',
          'Match has no active cycle for predictions.',
        );
      }

      const cycle = await tx.matchCycle.findUniqueOrThrow({
        where: { id: match.current_cycle_id },
      });

      const liveInnings =
        (await tx.innings.findFirst({
          where: { cycleId: cycle.id, status: 'LIVE' },
        })) ??
        (await tx.innings.findFirst({
          where: { cycleId: cycle.id },
          orderBy: { inningsNumber: 'desc' },
        }));

      const requestedOverRow = liveInnings
        ? await tx.over.findUnique({
            where: {
              inningsId_overNumber: {
                inningsId: liveInnings.id,
                overNumber: params.overNumber,
              },
            },
            select: { id: true },
          })
        : null;

      if (requestedOverRow) {
        // Lock the target over row before re-evaluating eligibility inside the transaction.
        await tx.$queryRaw`SELECT id FROM overs WHERE id = ${requestedOverRow.id}::uuid FOR UPDATE`;
      }

      const overs = liveInnings
        ? await tx.over.findMany({
            where: { inningsId: liveInnings.id },
            select: {
              id: true,
              overNumber: true,
              status: true,
              startedAt: true,
              totalDeliveries: true,
              legalBalls: true,
            },
            orderBy: { overNumber: 'asc' },
          })
        : [];

      const validation = validatePredictionTarget({
        input: buildEligibilityInput({
          matchStatus: match.status,
          oversPerInnings: match.overs_per_innings,
          ballsPerOver: match.balls_per_over,
          cycle,
          innings: liveInnings,
          overs,
        }),
        requestedInnings: params.inningsNumber,
        requestedOver: params.overNumber,
        ...(params.expectedCycle !== undefined ? { expectedCycle: params.expectedCycle } : {}),
      });

      if (!validation.ok) {
        const statusCode =
          validation.code === 'INVALID_INNINGS_NUMBER' || validation.code === 'INVALID_OVER_NUMBER'
            ? 400
            : 409;
        throw new PredictionDomainError(statusCode, validation.code, validation.message);
      }

      if (params.beforeInsertTestHook) {
        await params.beforeInsertTestHook(tx, validation.overId);
      }

      try {
        const created = await tx.prediction.create({
          data: {
            userId: params.userId,
            overId: validation.overId,
            bucket: toPrismaPredictionBucket(params.bucket),
            status: 'SUBMITTED',
          },
        });

        return {
          id: created.id,
          matchId: match.id,
          cycle: cycle.cycleNumber,
          innings: params.inningsNumber,
          over: params.overNumber,
          bucket: toApiPredictionBucket(created.bucket),
          status: toApiPredictionStatus(created.status),
          points: null,
          actualBucket: null,
          actualRuns: null,
          voidReason: null,
          createdAt: created.createdAt.toISOString(),
          lockedAt: null,
          scoredAt: null,
        };
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new PredictionDomainError(
            409,
            'PREDICTION_ALREADY_EXISTS',
            'You have already predicted this over.',
          );
        }
        throw err;
      }
    },
    client,
    {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      maxWait: 5_000,
      timeout: 10_000,
    },
  );
}

export interface ScoreOverPredictionsResult {
  overId: string;
  alreadyScored: boolean;
  actualBucket: PredictionBucket;
  totalRuns: number;
  scoredCount: number;
  revision: number | null;
}

/**
 * Idempotently scores all pending/locked predictions for a completed over in one set-based SQL
 * UPDATE and writes a bounded Top-20 `LEADERBOARD_UPDATED` outbox event.
 */
export async function scoreCompletedOverPredictionsTransactional(params: {
  overId: string;
  client?: DbClient;
  beforeCommitTestHook?: (tx: Prisma.TransactionClient) => Promise<void>;
}): Promise<ScoreOverPredictionsResult> {
  const client = params.client ?? prisma;

  return runInTransaction(
    async (tx) => {
      const lockedOvers = await tx.$queryRaw<
        Array<{
          id: string;
          match_id: string;
          innings_id: string;
          over_number: number;
          status: 'UPCOMING' | 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
          total_runs: number;
          legal_balls: number;
          predictions_scored_at: Date | null;
          balls_per_over: number;
          cycle_id: string;
          cycle_number: number;
          innings_number: number;
        }>
      >`
        SELECT
          o.id,
          o.match_id,
          o.innings_id,
          o.over_number,
          o.status,
          o.total_runs,
          o.legal_balls,
          o.predictions_scored_at,
          m.balls_per_over,
          i.cycle_id,
          mc.cycle_number,
          i.innings_number
        FROM overs o
        INNER JOIN innings i ON i.id = o.innings_id
        INNER JOIN match_cycles mc ON mc.id = i.cycle_id
        INNER JOIN matches m ON m.id = o.match_id
        WHERE o.id = ${params.overId}::uuid
        FOR UPDATE OF o
      `;

      const over = lockedOvers[0];
      if (!over) {
        throw new Error(`Cannot score predictions: over "${params.overId}" not found`);
      }

      const actualBucket = getPredictionBucket(over.total_runs);

      if (over.predictions_scored_at !== null) {
        return {
          overId: over.id,
          alreadyScored: true,
          actualBucket,
          totalRuns: over.total_runs,
          scoredCount: 0,
          revision: null,
        };
      }

      if (over.status !== 'COMPLETED' || over.legal_balls !== over.balls_per_over) {
        throw new Error(
          `Over ${over.over_number} (${over.id}) is not eligible for scoring (status=${over.status}, legalBalls=${over.legal_balls})`,
        );
      }

      const ptsZeroToFive = calculatePredictionPoints('0-5', actualBucket);
      const ptsSixToTen = calculatePredictionPoints('6-10', actualBucket);
      const ptsElevenPlus = calculatePredictionPoints('11+', actualBucket);

      const scoredCountRaw = await tx.$executeRaw`
        UPDATE predictions
        SET points = CASE bucket
          WHEN 'ZERO_TO_FIVE'::"PredictionBucket" THEN ${ptsZeroToFive}
          WHEN 'SIX_TO_TEN'::"PredictionBucket" THEN ${ptsSixToTen}
          WHEN 'ELEVEN_PLUS'::"PredictionBucket" THEN ${ptsElevenPlus}
          ELSE 0
        END,
        status = 'SCORED'::"PredictionStatus",
        scored_at = NOW(),
        updated_at = NOW()
        WHERE over_id = ${over.id}::uuid
          AND status IN ('SUBMITTED'::"PredictionStatus", 'LOCKED'::"PredictionStatus")
      `;

      await tx.$executeRaw`
        UPDATE overs
        SET actual_bucket = ${toPrismaPredictionBucket(actualBucket)}::"PredictionBucket",
            predictions_scored_at = NOW(),
            updated_at = NOW()
        WHERE id = ${over.id}::uuid
      `;

      const revisionRows = await tx.$queryRaw<Array<{ leaderboard_revision: number }>>`
        UPDATE matches
        SET leaderboard_revision = leaderboard_revision + 1,
            updated_at = NOW()
        WHERE id = ${over.match_id}
        RETURNING leaderboard_revision
      `;

      const revision = revisionRows[0]?.leaderboard_revision ?? 1;

      if (params.beforeCommitTestHook) {
        await params.beforeCommitTestHook(tx);
      }

      const topEntries = await getLeaderboard(
        {
          matchId: over.match_id,
          scope: 'cycle',
          cycleId: over.cycle_id,
          limit: 20,
        },
        tx as unknown as DbClient,
      );

      const nowIso = new Date().toISOString();
      await tx.outboxEvent.createMany({
        data: [
          {
            matchId: over.match_id,
            eventType: 'LEADERBOARD_UPDATED',
            aggregateId: over.id,
            idempotencyKey: `leaderboard:over:${over.id}:scored`,
            payload: {
              matchId: over.match_id,
              cycle: over.cycle_number,
              innings: over.innings_number,
              over: over.over_number,
              revision,
              entries: topEntries.map((entry) => ({
                rank: entry.rank,
                userId: entry.userId,
                name: entry.displayName,
                points: entry.totalPoints,
                correctPredictions: entry.correctPredictions,
                adjacentPredictions: entry.adjacentPredictions,
                totalPredictions: entry.totalScoredPredictions,
                accuracy: entry.accuracy,
              })),
              updatedAt: nowIso,
            },
          },
        ],
        skipDuplicates: true,
      });

      return {
        overId: over.id,
        alreadyScored: false,
        actualBucket,
        totalRuns: over.total_runs,
        scoredCount: Number(scoredCountRaw),
        revision,
      };
    },
    client,
    {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      maxWait: 5_000,
      timeout: 15_000,
    },
  );
}

/**
 * Marks predictions on abandoned/incomplete or unstarted overs in a completed innings as VOID.
 * Never voids COMPLETED overs awaiting or having completed scoring.
 */
export async function voidIncompleteAndUnstartedOversTransactional(params: {
  inningsId: string;
  overId?: string | undefined;
  reason: string;
  client?: DbClient;
}): Promise<{ voidedCount: number }> {
  const client = params.client ?? prisma;

  return runInTransaction(async (tx) => {
    const updated = params.overId
      ? await tx.$executeRaw`
            UPDATE predictions p
            SET status = 'VOID'::"PredictionStatus",
                points = NULL,
                scored_at = NULL,
                void_reason = ${params.reason},
                updated_at = NOW()
            FROM overs o
            WHERE p.over_id = o.id
              AND o.id = ${params.overId}::uuid
              AND o.status = 'ABANDONED'::"OverStatus"
              AND p.status IN ('SUBMITTED'::"PredictionStatus", 'LOCKED'::"PredictionStatus")
          `
      : await tx.$executeRaw`
            UPDATE predictions p
            SET status = 'VOID'::"PredictionStatus",
                points = NULL,
                scored_at = NULL,
                void_reason = ${params.reason},
                updated_at = NOW()
            FROM overs o
            WHERE p.over_id = o.id
              AND o.innings_id = ${params.inningsId}::uuid
              AND o.status IN ('ABANDONED'::"OverStatus", 'UPCOMING'::"OverStatus")
              AND p.status IN ('SUBMITTED'::"PredictionStatus", 'LOCKED'::"PredictionStatus")
          `;

    return { voidedCount: Number(updated) };
  }, client);
}

export async function getUserPredictionHistory(params: {
  matchId: string;
  userId: string;
  cycleNumber?: number | undefined;
  inningsNumber?: number | undefined;
  status?: PredictionStatus | undefined;
  limit?: number;
  cursor?: string | undefined;
  client?: DbClient;
}): Promise<{
  cycle: number | null;
  predictions: PredictionRecordView[];
  nextCursor: string | null;
  hasMore: boolean;
}> {
  const client = params.client ?? prisma;
  const limit = Math.max(1, Math.min(params.limit ?? 25, 100));

  const targetCycle = await resolveTargetCycle(params.matchId, params.cycleNumber, client);
  if (!targetCycle) {
    return { cycle: null, predictions: [], nextCursor: null, hasMore: false };
  }

  const where: Prisma.PredictionWhereInput = {
    userId: params.userId,
    ...(params.status ? { status: toPrismaPredictionStatus(params.status) } : {}),
    over: {
      matchId: params.matchId,
      innings: {
        cycleId: targetCycle.id,
        ...(params.inningsNumber !== undefined ? { inningsNumber: params.inningsNumber } : {}),
      },
    },
  };

  const rows = await client.prediction.findMany({
    where,
    include: {
      over: {
        select: {
          overNumber: true,
          status: true,
          totalRuns: true,
          actualBucket: true,
          innings: {
            select: {
              inningsNumber: true,
              cycle: { select: { cycleNumber: true } },
            },
          },
        },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const slice = hasMore ? rows.slice(0, limit) : rows;

  const predictions: PredictionRecordView[] = slice.map((p) => {
    // Derive logical locked status immediately when the target over has started even before background flush.
    const effectiveStatus: PredictionStatus =
      p.status === 'SUBMITTED' && p.over.status === 'IN_PROGRESS'
        ? 'locked'
        : toApiPredictionStatus(p.status);

    return {
      id: p.id,
      matchId: params.matchId,
      cycle: p.over.innings.cycle.cycleNumber,
      innings: p.over.innings.inningsNumber,
      over: p.over.overNumber,
      bucket: toApiPredictionBucket(p.bucket),
      status: effectiveStatus,
      points: p.points,
      actualBucket: p.over.actualBucket ? toApiPredictionBucket(p.over.actualBucket) : null,
      actualRuns: p.status === 'SCORED' || p.over.status === 'COMPLETED' ? p.over.totalRuns : null,
      voidReason: p.voidReason ?? null,
      createdAt: p.createdAt.toISOString(),
      lockedAt: p.lockedAt ? p.lockedAt.toISOString() : null,
      scoredAt: p.scoredAt ? p.scoredAt.toISOString() : null,
    };
  });

  const last = predictions[predictions.length - 1];
  return {
    cycle: targetCycle.cycleNumber,
    predictions,
    nextCursor: hasMore && last ? last.id : null,
    hasMore,
  };
}

export async function getUserPredictionStats(params: {
  matchId: string;
  userId: string;
  cycleNumber?: number | undefined;
  client?: DbClient;
}): Promise<PersonalPredictionStatsResponse> {
  const client = params.client ?? prisma;
  const targetCycle = await resolveTargetCycle(params.matchId, params.cycleNumber, client);
  if (!targetCycle) {
    return {
      matchId: params.matchId,
      cycle: null,
      totalPredictions: 0,
      scoredPredictions: 0,
      correctPredictions: 0,
      adjacentPredictions: 0,
      incorrectPredictions: 0,
      pendingPredictions: 0,
      voidPredictions: 0,
      totalPoints: 0,
      accuracy: null,
      currentStreak: 0,
      bestStreak: 0,
      rank: null,
    };
  }

  const [rows, rank] = await Promise.all([
    client.prediction.findMany({
      where: {
        userId: params.userId,
        over: {
          matchId: params.matchId,
          innings: { cycleId: targetCycle.id },
        },
      },
      include: {
        over: {
          select: {
            overNumber: true,
            innings: { select: { inningsNumber: true } },
          },
        },
      },
    }),
    findUserLeaderboardRank({
      matchId: params.matchId,
      userId: params.userId,
      cycleId: targetCycle.id,
      client,
    }),
  ]);

  const computed = computePersonalPredictionStats(
    rows.map((r) => ({
      status: r.status,
      points: r.points,
      inningsNumber: r.over.innings.inningsNumber,
      overNumber: r.over.overNumber,
      createdAt: r.createdAt,
    })),
  );

  return {
    matchId: params.matchId,
    cycle: targetCycle.cycleNumber,
    ...computed,
    rank,
  };
}

export async function findUserLeaderboardRank(params: {
  matchId: string;
  userId: string;
  cycleId?: string | null;
  client?: DbClient;
}): Promise<number | null> {
  const client = params.client ?? prisma;

  const rows = params.cycleId
    ? await client.$queryRaw<Array<{ rank: bigint }>>`
        WITH ranked AS (
          SELECT
            u.id AS user_id,
            ROW_NUMBER() OVER (
              ORDER BY
                COALESCE(SUM(p.points), 0) DESC,
                COUNT(*) FILTER (WHERE p.points = 10) DESC,
                u.id ASC
            )::bigint AS rank
          FROM predictions p
          INNER JOIN overs o ON o.id = p.over_id
          INNER JOIN innings i ON i.id = o.innings_id
          INNER JOIN users u ON u.id = p.user_id
          WHERE i.match_id = ${params.matchId}
            AND i.cycle_id = ${params.cycleId}::uuid
            AND p.status = 'SCORED'::"PredictionStatus"
            AND p.points IS NOT NULL
          GROUP BY u.id
        )
        SELECT rank FROM ranked WHERE user_id = ${params.userId}::uuid
      `
    : await client.$queryRaw<Array<{ rank: bigint }>>`
        WITH ranked AS (
          SELECT
            u.id AS user_id,
            ROW_NUMBER() OVER (
              ORDER BY
                COALESCE(SUM(p.points), 0) DESC,
                COUNT(*) FILTER (WHERE p.points = 10) DESC,
                u.id ASC
            )::bigint AS rank
          FROM predictions p
          INNER JOIN overs o ON o.id = p.over_id
          INNER JOIN innings i ON i.id = o.innings_id
          INNER JOIN users u ON u.id = p.user_id
          WHERE i.match_id = ${params.matchId}
            AND p.status = 'SCORED'::"PredictionStatus"
            AND p.points IS NOT NULL
          GROUP BY u.id
        )
        SELECT rank FROM ranked WHERE user_id = ${params.userId}::uuid
      `;

  return rows[0] ? Number(rows[0].rank) : null;
}

export async function getLeaderboard(
  options: GetLeaderboardOptions,
  client: DbClient = prisma,
): Promise<LeaderboardEntry[]> {
  const scope = options.scope ?? 'cycle';
  const limit = Math.max(1, Math.min(options.limit ?? 50, 200));

  let targetCycleId = options.cycleId ?? null;
  if (scope === 'cycle' && !targetCycleId) {
    targetCycleId = await resolveTargetCycleId(options.matchId, client);
    if (!targetCycleId) {
      return [];
    }
  }

  const rows =
    scope === 'cycle'
      ? await client.$queryRaw<RawLeaderboardRow[]>`
          SELECT
            u.id AS user_id,
            u.name AS display_name,
            COALESCE(SUM(p.points), 0)::bigint AS total_points,
            COUNT(*) FILTER (WHERE p.points = 10)::bigint AS correct_predictions,
            COUNT(*) FILTER (WHERE p.points = 3)::bigint AS adjacent_predictions,
            COUNT(*)::bigint AS total_scored_predictions,
            ROW_NUMBER() OVER (
              ORDER BY
                COALESCE(SUM(p.points), 0) DESC,
                COUNT(*) FILTER (WHERE p.points = 10) DESC,
                u.id ASC
            )::bigint AS rank
          FROM predictions p
          INNER JOIN overs o ON o.id = p.over_id
          INNER JOIN innings i ON i.id = o.innings_id
          INNER JOIN users u ON u.id = p.user_id
          WHERE i.match_id = ${options.matchId}
            AND i.cycle_id = ${targetCycleId}::uuid
            AND p.status = 'SCORED'::"PredictionStatus"
            AND p.points IS NOT NULL
          GROUP BY u.id, u.name
          ORDER BY total_points DESC, correct_predictions DESC, u.id ASC
          LIMIT ${limit}
        `
      : await client.$queryRaw<RawLeaderboardRow[]>`
          SELECT
            u.id AS user_id,
            u.name AS display_name,
            COALESCE(SUM(p.points), 0)::bigint AS total_points,
            COUNT(*) FILTER (WHERE p.points = 10)::bigint AS correct_predictions,
            COUNT(*) FILTER (WHERE p.points = 3)::bigint AS adjacent_predictions,
            COUNT(*)::bigint AS total_scored_predictions,
            ROW_NUMBER() OVER (
              ORDER BY
                COALESCE(SUM(p.points), 0) DESC,
                COUNT(*) FILTER (WHERE p.points = 10) DESC,
                u.id ASC
            )::bigint AS rank
          FROM predictions p
          INNER JOIN overs o ON o.id = p.over_id
          INNER JOIN innings i ON i.id = o.innings_id
          INNER JOIN users u ON u.id = p.user_id
          WHERE i.match_id = ${options.matchId}
            AND p.status = 'SCORED'::"PredictionStatus"
            AND p.points IS NOT NULL
          GROUP BY u.id, u.name
          ORDER BY total_points DESC, correct_predictions DESC, u.id ASC
          LIMIT ${limit}
        `;

  return rows.map((row) => {
    const totalPoints = Number(row.total_points);
    const correctPredictions = Number(row.correct_predictions);
    const adjacentPredictions = Number(row.adjacent_predictions);
    const totalScoredPredictions = Number(row.total_scored_predictions);
    const accuracy =
      totalScoredPredictions > 0
        ? Number(((correctPredictions / totalScoredPredictions) * 100).toFixed(2))
        : 0;

    return {
      userId: row.user_id,
      displayName: row.display_name,
      totalPoints,
      correctPredictions,
      adjacentPredictions,
      totalScoredPredictions,
      accuracy,
      rank: Number(row.rank),
    };
  });
}

export async function getLeaderboardPaginated(params: {
  matchId: string;
  scope: LeaderboardScope;
  cycleNumber?: number | undefined;
  page: number;
  limit: number;
  client?: DbClient;
}): Promise<{
  cycle: number | null;
  totalUsers: number;
  entries: PublicLeaderboardEntry[];
}> {
  const client = params.client ?? prisma;
  const page = Math.max(1, params.page);
  const limit = Math.max(1, Math.min(params.limit, 100));
  const offset = (page - 1) * limit;

  const targetCycle =
    params.scope === 'current'
      ? await resolveTargetCycle(params.matchId, params.cycleNumber, client)
      : null;

  if (params.scope === 'current' && !targetCycle) {
    return { cycle: null, totalUsers: 0, entries: [] };
  }

  const rows =
    params.scope === 'current' && targetCycle
      ? await client.$queryRaw<Array<RawLeaderboardRow & { total_users: bigint }>>`
          WITH ranked AS (
            SELECT
              u.id AS user_id,
              u.name AS display_name,
              COALESCE(SUM(p.points), 0)::bigint AS total_points,
              COUNT(*) FILTER (WHERE p.points = 10)::bigint AS correct_predictions,
              COUNT(*) FILTER (WHERE p.points = 3)::bigint AS adjacent_predictions,
              COUNT(*)::bigint AS total_scored_predictions,
              ROW_NUMBER() OVER (
                ORDER BY
                  COALESCE(SUM(p.points), 0) DESC,
                  COUNT(*) FILTER (WHERE p.points = 10) DESC,
                  u.id ASC
              )::bigint AS rank,
              COUNT(*) OVER ()::bigint AS total_users
            FROM predictions p
            INNER JOIN overs o ON o.id = p.over_id
            INNER JOIN innings i ON i.id = o.innings_id
            INNER JOIN users u ON u.id = p.user_id
            WHERE i.match_id = ${params.matchId}
              AND i.cycle_id = ${targetCycle.id}::uuid
              AND p.status = 'SCORED'::"PredictionStatus"
              AND p.points IS NOT NULL
            GROUP BY u.id, u.name
          )
          SELECT * FROM ranked
          ORDER BY rank ASC
          LIMIT ${limit}
          OFFSET ${offset}
        `
      : await client.$queryRaw<Array<RawLeaderboardRow & { total_users: bigint }>>`
          WITH ranked AS (
            SELECT
              u.id AS user_id,
              u.name AS display_name,
              COALESCE(SUM(p.points), 0)::bigint AS total_points,
              COUNT(*) FILTER (WHERE p.points = 10)::bigint AS correct_predictions,
              COUNT(*) FILTER (WHERE p.points = 3)::bigint AS adjacent_predictions,
              COUNT(*)::bigint AS total_scored_predictions,
              ROW_NUMBER() OVER (
                ORDER BY
                  COALESCE(SUM(p.points), 0) DESC,
                  COUNT(*) FILTER (WHERE p.points = 10) DESC,
                  u.id ASC
              )::bigint AS rank,
              COUNT(*) OVER ()::bigint AS total_users
            FROM predictions p
            INNER JOIN overs o ON o.id = p.over_id
            INNER JOIN innings i ON i.id = o.innings_id
            INNER JOIN users u ON u.id = p.user_id
            WHERE i.match_id = ${params.matchId}
              AND p.status = 'SCORED'::"PredictionStatus"
              AND p.points IS NOT NULL
            GROUP BY u.id, u.name
          )
          SELECT * FROM ranked
          ORDER BY rank ASC
          LIMIT ${limit}
          OFFSET ${offset}
        `;

  const totalUsers = rows[0] ? Number(rows[0].total_users) : 0;
  const entries: PublicLeaderboardEntry[] = rows.map((row) => {
    const correctPredictions = Number(row.correct_predictions);
    const totalPredictions = Number(row.total_scored_predictions);
    return {
      rank: Number(row.rank),
      userId: row.user_id,
      name: row.display_name,
      points: Number(row.total_points),
      correctPredictions,
      adjacentPredictions: Number(row.adjacent_predictions),
      totalPredictions,
      accuracy:
        totalPredictions > 0
          ? Number(((correctPredictions / totalPredictions) * 100).toFixed(2))
          : 0,
    };
  });

  return {
    cycle: targetCycle?.cycleNumber ?? null,
    totalUsers,
    entries,
  };
}
