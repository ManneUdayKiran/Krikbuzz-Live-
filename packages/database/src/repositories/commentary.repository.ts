import { formatOvers } from '@krikbuzz/cricket-engine';
import type {
  CommentaryCoverageStats,
  CommentaryItemDto,
  CommentarySourceType,
  CommentaryStatusType,
} from '@krikbuzz/shared';
import { CommentarySource, CommentaryStatus, Prisma } from '@prisma/client';
import { prisma } from '../client.js';
import { toSafeSeqNumber } from '../utils/serialization.js';
import { type DbClient, runInTransaction } from '../utils/transaction.js';

export interface AuthoritativeBallRecord {
  id: string;
  matchId: string;
  cycle: number;
  innings: number;
  overNumber: number;
  ballsPerOver: number;
  overLabel: string;
  seq: number;
  deliveryNumber: number;
  legalBallNumber: number | null;
  batsman: string;
  nonStriker: string;
  bowler: string;
  dismissedPlayer: string | null;
  fielder: string | null;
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
  boundaryType: string | null;
  matchPhase: string | null;
  isWicket: boolean;
  wicketType: 'BOWLED' | 'CAUGHT' | 'LBW' | 'RUN_OUT' | 'STUMPED' | 'HIT_WICKET' | null;
  creditedToBowler: boolean;
  inningsRunsAfter: number;
  inningsWicketsAfter: number;
  inningsLegalBallsAfter: number;
  shotType: string | null;
  shotDirection: string | null;
  commentary: string | null;
  commentaryStatus: CommentaryStatusType;
  commentarySource: CommentarySourceType | null;
  commentaryVersion: number;
  commentaryAttempts: number;
  occurredAt: Date;
}

export function toApiCommentarySource(
  source: CommentarySource | null | undefined,
): CommentarySourceType | null {
  if (source === CommentarySource.AI) return 'ai';
  if (source === CommentarySource.TEMPLATE) return 'template';
  return null;
}

export async function loadAuthoritativeBallForCommentary(
  ballId: string,
  client: DbClient = prisma,
): Promise<AuthoritativeBallRecord | null> {
  const row = await client.ball.findUnique({
    where: { id: ballId },
    include: {
      match: { select: { ballsPerOver: true } },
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
  });

  if (!row) {
    return null;
  }

  const ballsPerOver = row.match.ballsPerOver || 6;
  const completedOversBefore = row.over.overNumber - 1;
  const overLabel =
    row.legalBallNumber !== null
      ? `${completedOversBefore}.${row.legalBallNumber}`
      : formatOvers(row.inningsLegalBallsAfter, ballsPerOver);

  return {
    id: row.id,
    matchId: row.matchId,
    cycle: row.innings.cycle.cycleNumber,
    innings: row.innings.inningsNumber,
    overNumber: row.over.overNumber,
    ballsPerOver,
    overLabel,
    seq: toSafeSeqNumber(row.seq),
    deliveryNumber: row.deliveryNumber,
    legalBallNumber: row.legalBallNumber,
    batsman: row.striker.name,
    nonStriker: row.nonStriker.name,
    bowler: row.bowler.name,
    dismissedPlayer: row.dismissedPlayer?.name ?? null,
    fielder: row.fielder?.name ?? null,
    extraType: row.extraType,
    runsOffBat: row.runsOffBat,
    wideRuns: row.wideRuns,
    noBallRuns: row.noBallRuns,
    byeRuns: row.byeRuns,
    legByeRuns: row.legByeRuns,
    totalRuns: row.totalRuns,
    isLegal: row.isLegal,
    isFreeHit: row.isFreeHit,
    completedRunningRuns: row.completedRunningRuns,
    boundaryType: row.boundaryType,
    matchPhase: row.matchPhase,
    isWicket: row.isWicket,
    wicketType: row.wicketType,
    creditedToBowler: row.creditedToBowler,
    inningsRunsAfter: row.inningsRunsAfter,
    inningsWicketsAfter: row.inningsWicketsAfter,
    inningsLegalBallsAfter: row.inningsLegalBallsAfter,
    shotType: row.shotType,
    shotDirection: row.shotDirection,
    commentary: row.commentary,
    commentaryStatus: row.commentaryStatus,
    commentarySource: toApiCommentarySource(row.commentarySource),
    commentaryVersion: row.commentaryVersion,
    commentaryAttempts: row.commentaryAttempts,
    occurredAt: row.occurredAt,
  };
}

/**
 * Acquires a bounded processing lease on a Ball row that still needs AI commentary.
 * Rejects rows that already have COMPLETED AI commentary or an active un-expired worker claim.
 */
export async function acquireBallCommentaryClaim(params: {
  ballId: string;
  claimToken: string;
  leaseMs: number;
  allowFallbackUpgrade?: boolean;
  client?: DbClient;
}): Promise<boolean> {
  const db = params.client ?? prisma;
  const leaseSeconds = Math.max(2, Math.ceil(params.leaseMs / 1000));
  const allowedStatuses = params.allowFallbackUpgrade
    ? ['PENDING', 'FAILED', 'PROCESSING', 'FALLBACK']
    : ['PENDING', 'FAILED', 'PROCESSING'];

  const updated = await db.$executeRaw`
    UPDATE balls
    SET commentary_status = CASE
          WHEN commentary_status = 'FALLBACK' THEN 'FALLBACK'::"CommentaryStatus"
          ELSE 'PROCESSING'::"CommentaryStatus"
        END,
        commentary_processing_token = ${params.claimToken},
        commentary_processing_until = NOW() + make_interval(secs => ${leaseSeconds}),
        commentary_attempts = commentary_attempts + 1,
        commentary_last_attempt_at = NOW(),
        updated_at = NOW()
    WHERE id = ${params.ballId}::uuid
      AND commentary_status <> 'COMPLETED'
      AND commentary_status::text = ANY(${allowedStatuses}::text[])
      AND (
        commentary_processing_until IS NULL
        OR commentary_processing_until <= NOW()
      )
  `;

  return Number(updated) > 0;
}

interface UpdatedBallCommentaryRow {
  id: string;
  match_id: string;
  seq: bigint;
  commentary_version: number;
  commentary_generated_at: Date;
}

export async function persistAiCommentaryTransactional(params: {
  ballId: string;
  claimToken: string;
  commentary: string;
  model: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  latencyMs?: number | null;
  cycle: number;
  innings: number;
  client?: DbClient;
}): Promise<{
  persisted: boolean;
  version: number;
  seq: number | null;
}> {
  const root = params.client ?? prisma;

  return runInTransaction(async (tx) => {
    const rows = await tx.$queryRaw<UpdatedBallCommentaryRow[]>`
      UPDATE balls
      SET commentary = ${params.commentary},
          commentary_status = 'COMPLETED'::"CommentaryStatus",
          commentary_source = 'AI'::"CommentarySource",
          commentary_model = ${params.model},
          commentary_generated_at = NOW(),
          commentary_version = commentary_version + 1,
          commentary_processing_token = NULL,
          commentary_processing_until = NULL,
          commentary_next_retry_at = NULL,
          commentary_error_code = NULL,
          commentary_input_tokens = ${params.inputTokens ?? null},
          commentary_output_tokens = ${params.outputTokens ?? null},
          commentary_latency_ms = ${params.latencyMs ?? null},
          updated_at = NOW()
      WHERE id = ${params.ballId}::uuid
        AND commentary_status <> 'COMPLETED'
        AND (commentary_processing_token = ${params.claimToken} OR commentary_processing_token IS NULL)
      RETURNING id, match_id, seq, commentary_version, commentary_generated_at
    `;

    const updated = rows[0];
    if (!updated) {
      return { persisted: false, version: 0, seq: null };
    }

    const seq = toSafeSeqNumber(updated.seq);
    const generatedAtIso = updated.commentary_generated_at.toISOString();

    await tx.outboxEvent.create({
      data: {
        matchId: updated.match_id,
        eventType: 'COMMENTARY_GENERATED',
        aggregateId: updated.id,
        idempotencyKey: `commentary:${updated.id}:version:${updated.commentary_version}`,
        seq: updated.seq,
        payload: {
          type: 'commentary',
          matchId: updated.match_id,
          seq,
          cycle: params.cycle,
          innings: params.innings,
          ballId: updated.id,
          version: updated.commentary_version,
          text: params.commentary,
          source: 'ai',
          status: 'COMPLETED',
          model: params.model,
          generatedAt: generatedAtIso,
          timestamp: generatedAtIso,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      persisted: true,
      version: updated.commentary_version,
      seq,
    };
  }, root);
}

/**
 * Persists factual TEMPLATE fallback commentary without ever overwriting already-completed AI commentary.
 */
export async function persistFallbackCommentaryTransactional(params: {
  ballId: string;
  claimToken: string;
  commentary: string;
  errorCode: string;
  nextRetryAt: Date | null;
  cycle: number;
  innings: number;
  client?: DbClient;
}): Promise<{
  persisted: boolean;
  version: number;
  seq: number | null;
}> {
  const root = params.client ?? prisma;

  return runInTransaction(async (tx) => {
    const existing = await tx.ball.findUnique({
      where: { id: params.ballId },
      select: {
        id: true,
        matchId: true,
        seq: true,
        commentaryStatus: true,
        commentary: true,
        commentaryVersion: true,
        commentaryProcessingToken: true,
      },
    });

    if (!existing || existing.commentaryStatus === CommentaryStatus.COMPLETED) {
      return { persisted: false, version: existing?.commentaryVersion ?? 0, seq: null };
    }

    if (
      existing.commentaryProcessingToken &&
      existing.commentaryProcessingToken !== params.claimToken
    ) {
      return { persisted: false, version: existing.commentaryVersion, seq: null };
    }

    // If FALLBACK already exists on this delivery, keep existing version/text and only update retry metadata.
    if (existing.commentaryStatus === CommentaryStatus.FALLBACK && existing.commentary) {
      await tx.$executeRaw`
        UPDATE balls
        SET commentary_processing_token = NULL,
            commentary_processing_until = NULL,
            commentary_error_code = ${params.errorCode.slice(0, 64)},
            commentary_next_retry_at = ${params.nextRetryAt},
            updated_at = NOW()
        WHERE id = ${params.ballId}::uuid
          AND commentary_status = 'FALLBACK'
          AND (commentary_processing_token = ${params.claimToken} OR commentary_processing_token IS NULL)
      `;
      return {
        persisted: false,
        version: existing.commentaryVersion,
        seq: toSafeSeqNumber(existing.seq),
      };
    }

    const rows = await tx.$queryRaw<UpdatedBallCommentaryRow[]>`
      UPDATE balls
      SET commentary = ${params.commentary},
          commentary_status = 'FALLBACK'::"CommentaryStatus",
          commentary_source = 'TEMPLATE'::"CommentarySource",
          commentary_model = NULL,
          commentary_generated_at = NOW(),
          commentary_version = commentary_version + 1,
          commentary_processing_token = NULL,
          commentary_processing_until = NULL,
          commentary_next_retry_at = ${params.nextRetryAt},
          commentary_error_code = ${params.errorCode.slice(0, 64)},
          updated_at = NOW()
      WHERE id = ${params.ballId}::uuid
        AND commentary_status <> 'COMPLETED'
        AND (commentary_processing_token = ${params.claimToken} OR commentary_processing_token IS NULL)
      RETURNING id, match_id, seq, commentary_version, commentary_generated_at
    `;

    const updated = rows[0];
    if (!updated) {
      return { persisted: false, version: 0, seq: null };
    }

    const seq = toSafeSeqNumber(updated.seq);
    const generatedAtIso = updated.commentary_generated_at.toISOString();

    await tx.outboxEvent.create({
      data: {
        matchId: updated.match_id,
        eventType: 'COMMENTARY_GENERATED',
        aggregateId: updated.id,
        idempotencyKey: `commentary:${updated.id}:version:${updated.commentary_version}`,
        seq: updated.seq,
        payload: {
          type: 'commentary',
          matchId: updated.match_id,
          seq,
          cycle: params.cycle,
          innings: params.innings,
          ballId: updated.id,
          version: updated.commentary_version,
          text: params.commentary,
          source: 'template',
          status: 'FALLBACK',
          model: null,
          generatedAt: generatedAtIso,
          timestamp: generatedAtIso,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      persisted: true,
      version: updated.commentary_version,
      seq,
    };
  }, root);
}

export async function releaseCommentaryClaimOnRetryableFailure(params: {
  ballId: string;
  claimToken: string;
  errorCode: string;
  nextRetryAt: Date;
  client?: DbClient;
}): Promise<void> {
  const db = params.client ?? prisma;
  await db.$executeRaw`
    UPDATE balls
    SET commentary_status = CASE
          WHEN commentary_status = 'FALLBACK' THEN 'FALLBACK'::"CommentaryStatus"
          ELSE 'FAILED'::"CommentaryStatus"
        END,
        commentary_processing_token = NULL,
        commentary_processing_until = NULL,
        commentary_error_code = ${params.errorCode.slice(0, 64)},
        commentary_next_retry_at = ${params.nextRetryAt},
        updated_at = NOW()
    WHERE id = ${params.ballId}::uuid
      AND commentary_status <> 'COMPLETED'
      AND commentary_processing_token = ${params.claimToken}
  `;
}

export async function findCommentariesInRange(params: {
  matchId: string;
  fromSeq: number;
  toSeq: number;
  client?: DbClient;
}): Promise<{ matchExists: boolean; items: CommentaryItemDto[] }> {
  const db = params.client ?? prisma;
  const match = await db.match.findUnique({
    where: { id: params.matchId },
    select: { id: true },
  });

  if (!match) {
    return { matchExists: false, items: [] };
  }

  const rows = await db.ball.findMany({
    where: {
      matchId: params.matchId,
      seq: {
        gte: BigInt(params.fromSeq),
        lte: BigInt(params.toSeq),
      },
    },
    select: {
      id: true,
      matchId: true,
      seq: true,
      commentary: true,
      commentaryStatus: true,
      commentarySource: true,
      commentaryVersion: true,
      commentaryModel: true,
      commentaryGeneratedAt: true,
      innings: {
        select: {
          inningsNumber: true,
          cycle: { select: { cycleNumber: true } },
        },
      },
    },
    orderBy: { seq: 'asc' },
  });

  return {
    matchExists: true,
    items: rows
      .filter((r) => Boolean(r.commentary && r.commentary.trim().length > 0))
      .map((r) => ({
        seq: toSafeSeqNumber(r.seq),
        ballId: r.id,
        matchId: r.matchId,
        cycle: r.innings.cycle.cycleNumber,
        innings: r.innings.inningsNumber,
        text: r.commentary!,
        version: Math.max(1, r.commentaryVersion),
        source: toApiCommentarySource(r.commentarySource) ?? 'template',
        status: r.commentaryStatus,
        model: r.commentaryModel,
        generatedAt: r.commentaryGeneratedAt ? r.commentaryGeneratedAt.toISOString() : null,
      })),
  };
}

export interface RecoveryCandidateBall {
  id: string;
  matchId: string;
  seq: number;
  commentaryStatus: CommentaryStatusType;
  occurredAt: Date;
}

export async function findDeliveriesNeedingCommentaryRecovery(params: {
  matchId?: string;
  limit: number;
  includeFallback?: boolean;
  prioritizeRecentFirst?: boolean;
  matureAgeMs?: number;
  client?: DbClient;
}): Promise<RecoveryCandidateBall[]> {
  const db = params.client ?? prisma;
  const safeLimit = Math.max(1, Math.min(params.limit, 500));
  const includeFallback = params.includeFallback ?? true;
  const orderDirection =
    params.prioritizeRecentFirst === false ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const minAgeThreshold =
    params.matureAgeMs && params.matureAgeMs > 0
      ? new Date(Date.now() - params.matureAgeMs)
      : new Date();

  const statuses = includeFallback
    ? ['PENDING', 'FAILED', 'PROCESSING', 'FALLBACK']
    : ['PENDING', 'FAILED', 'PROCESSING'];

  const matchFilter = params.matchId ? Prisma.sql`AND match_id = ${params.matchId}` : Prisma.empty;

  const rows = await db.$queryRaw<
    Array<{
      id: string;
      match_id: string;
      seq: bigint;
      commentary_status: CommentaryStatus;
      occurred_at: Date;
    }>
  >`
    SELECT id, match_id, seq, commentary_status, occurred_at
    FROM balls
    WHERE commentary_status::text = ANY(${statuses}::text[])
      ${matchFilter}
      AND (
        (commentary_status IN ('PENDING', 'FAILED') AND occurred_at <= ${minAgeThreshold} AND (commentary_next_retry_at IS NULL OR commentary_next_retry_at <= NOW()))
        OR (commentary_status = 'PROCESSING' AND (commentary_processing_until IS NULL OR commentary_processing_until <= NOW()))
        OR (commentary_status = 'FALLBACK' AND (commentary_next_retry_at IS NULL OR commentary_next_retry_at <= NOW()))
      )
    ORDER BY occurred_at ${orderDirection}, seq ${orderDirection}
    LIMIT ${safeLimit}
  `;

  return rows.map((r) => ({
    id: r.id,
    matchId: r.match_id,
    seq: toSafeSeqNumber(r.seq),
    commentaryStatus: r.commentary_status,
    occurredAt: r.occurred_at,
  }));
}

interface RawCoverageRow {
  total_count: bigint;
  ai_count: bigint;
  fallback_count: bigint;
  pending_count: bigint;
  processing_count: bigint;
  failed_count: bigint;
  mature_total: bigint;
  mature_ai: bigint;
  total_in_tokens: bigint | null;
  total_out_tokens: bigint | null;
  oldest_pending_ms: number | null;
}

export async function getCommentaryCoverageStats(params?: {
  matchId?: string;
  cycleId?: string;
  matureWindowSeconds?: number;
  client?: DbClient;
}): Promise<{
  stats: CommentaryCoverageStats;
  totalInputTokens: number;
  totalOutputTokens: number;
  oldestPendingAgeMs: number | null;
}> {
  const db = params?.client ?? prisma;
  const matureWindowSec = Math.max(5, params?.matureWindowSeconds ?? 15);
  const matchClause = params?.matchId
    ? Prisma.sql`AND b.match_id = ${params.matchId}`
    : Prisma.empty;
  const cycleJoin = params?.cycleId
    ? Prisma.sql`JOIN innings i ON i.id = b.innings_id AND i.cycle_id = ${params.cycleId}::uuid`
    : Prisma.empty;

  const rows = await db.$queryRaw<RawCoverageRow[]>`
    SELECT
      COUNT(*)::bigint AS total_count,
      COUNT(*) FILTER (WHERE b.commentary_status = 'COMPLETED' AND b.commentary_source = 'AI')::bigint AS ai_count,
      COUNT(*) FILTER (WHERE b.commentary_status = 'FALLBACK')::bigint AS fallback_count,
      COUNT(*) FILTER (WHERE b.commentary_status = 'PENDING')::bigint AS pending_count,
      COUNT(*) FILTER (WHERE b.commentary_status = 'PROCESSING')::bigint AS processing_count,
      COUNT(*) FILTER (WHERE b.commentary_status = 'FAILED')::bigint AS failed_count,
      COUNT(*) FILTER (WHERE b.occurred_at <= NOW() - make_interval(secs => ${matureWindowSec}))::bigint AS mature_total,
      COUNT(*) FILTER (
        WHERE b.occurred_at <= NOW() - make_interval(secs => ${matureWindowSec})
          AND b.commentary_status = 'COMPLETED'
          AND b.commentary_source = 'AI'
      )::bigint AS mature_ai,
      COALESCE(SUM(b.commentary_input_tokens), 0)::bigint AS total_in_tokens,
      COALESCE(SUM(b.commentary_output_tokens), 0)::bigint AS total_out_tokens,
      EXTRACT(EPOCH FROM (NOW() - MIN(b.occurred_at) FILTER (WHERE b.commentary_status IN ('PENDING', 'FAILED', 'PROCESSING')))) * 1000 AS oldest_pending_ms
    FROM balls b
    ${cycleJoin}
    WHERE 1 = 1
      ${matchClause}
  `;

  const row = rows[0];
  const total = Number(row?.total_count ?? 0n);
  const aiCount = Number(row?.ai_count ?? 0n);
  const fallbackCount = Number(row?.fallback_count ?? 0n);
  const pendingCount = Number(row?.pending_count ?? 0n);
  const processingCount = Number(row?.processing_count ?? 0n);
  const failedCount = Number(row?.failed_count ?? 0n);
  const matureTotal = Number(row?.mature_total ?? 0n);
  const matureAi = Number(row?.mature_ai ?? 0n);

  const pct = (num: number, den: number): number =>
    den === 0 ? 0 : Number(((num * 100) / den).toFixed(2));

  return {
    stats: {
      totalCommittedDeliveries: total,
      aiCompletedCount: aiCount,
      fallbackCount,
      pendingCount,
      processingCount,
      failedCount,
      aiCoveragePct: pct(aiCount, total),
      overallAvailabilityPct: pct(aiCount + fallbackCount, total),
      matureDeliveries: matureTotal,
      matureAiCoveragePct: pct(matureAi, matureTotal),
    },
    totalInputTokens: Number(row?.total_in_tokens ?? 0n),
    totalOutputTokens: Number(row?.total_out_tokens ?? 0n),
    oldestPendingAgeMs:
      row?.oldest_pending_ms !== null && row?.oldest_pending_ms !== undefined
        ? Math.max(0, Math.round(Number(row.oldest_pending_ms)))
        : null,
  };
}
