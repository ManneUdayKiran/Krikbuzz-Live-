import { Prisma } from '@prisma/client';
import type {
  AdminAskOverviewMetrics,
  AdminAuditLogEntry,
  AdminAuditLogsResponse,
  AdminChatMessageItem,
  AdminChatMessagesResponse,
  AdminChatModerationResponse,
  AdminHideChatMessageResponse,
  AdminLiveMatchSummary,
  AdminOversListResponse,
  AdminOverviewKpis,
  AdminPredictionsListResponse,
  AdminPredictionsOverviewResponse,
  AdminRecentActivityItem,
  AdminTimeRange,
  AdminTimeSeriesPoint,
  AdminUpdateUserStatusResponse,
  AdminUserDetailResponse,
  AdminUsersListResponse,
  PredictionBucket,
  UserRole,
} from '@krikbuzz/shared';
import { prisma } from '../client.js';
import {
  toApiMatchStatus,
  toApiPredictionBucket,
  toSafeSeqNumber,
} from '../utils/serialization.js';
import { runInTransaction, type DbClient } from '../utils/transaction.js';

export class AdminRepositoryError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'AdminRepositoryError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function mapRole(role: string): UserRole {
  return role === 'ADMIN' ? 'admin' : 'fan';
}

export async function recordAdminAuditLog(params: {
  adminId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  status?: string;
  client?: DbClient;
}): Promise<{ id: string }> {
  const db = params.client ?? prisma;
  const created = await db.adminAuditLog.create({
    data: {
      adminId: params.adminId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId ?? null,
      reason: params.reason ?? null,
      metadata: params.metadata ? (params.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
      status: params.status ?? 'SUCCESS',
    },
    select: { id: true },
  });
  return created;
}

export async function recordAdminAuditLogSafe(params: {
  adminId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  status?: string;
}): Promise<void> {
  try {
    await recordAdminAuditLog(params);
  } catch {
    // Non-blocking audit logging must not interrupt primary flows when telemetry write fails.
  }
}

export async function recordChatModerationLogSafe(params: {
  matchId: string;
  status: 'APPROVED' | 'BLOCKED' | 'RATE_LIMITED' | 'PROVIDER_FAILED';
  source: 'LOCAL' | 'GROQ' | 'SYSTEM';
  category?: string | null;
  latencyMs?: number | null;
}): Promise<void> {
  try {
    await prisma.chatModerationLog.create({
      data: {
        matchId: params.matchId,
        status: params.status,
        source: params.source,
        category: params.category ?? null,
        latencyMs:
          typeof params.latencyMs === 'number' && Number.isFinite(params.latencyMs)
            ? Math.max(0, Math.round(params.latencyMs))
            : null,
      },
    });
  } catch {
    // Telemetry is best-effort and must never fail chat endpoints.
  }
}

export async function recordAskQueryLogSafe(params: {
  matchId: string;
  intent: string;
  status:
    | 'ANSWERED'
    | 'UNSUPPORTED'
    | 'CLARIFICATION'
    | 'GUARDRAIL_FAILED'
    | 'PROVIDER_FAILED'
    | 'RATE_LIMITED';
  source: 'GROQ' | 'FALLBACK' | 'CACHE' | 'SYSTEM';
  inputTokens?: number | null;
  outputTokens?: number | null;
  latencyMs?: number | null;
}): Promise<void> {
  try {
    await prisma.askQueryLog.create({
      data: {
        matchId: params.matchId,
        intent: params.intent.slice(0, 64),
        status: params.status,
        source: params.source,
        inputTokens: params.inputTokens ?? null,
        outputTokens: params.outputTokens ?? null,
        latencyMs:
          typeof params.latencyMs === 'number' && Number.isFinite(params.latencyMs)
            ? Math.max(0, Math.round(params.latencyMs))
            : null,
      },
    });
  } catch {
    // Telemetry is best-effort and must never fail Ask the Match responses.
  }
}

interface RawTimeBucketRow {
  bucket_ts: Date;
  balls: bigint;
  chats: bigint;
  blocked_chats: bigint;
  predictions: bigint;
  ai_questions: bigint;
  ai_completed_commentary: bigint;
  ai_fallback_commentary: bigint;
}

function formatBucketLabel(date: Date, range: AdminTimeRange): string {
  if (range === '7d') {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
}

export async function getAdminAnalyticsSeries(
  range: AdminTimeRange,
  client: DbClient = prisma,
): Promise<AdminTimeSeriesPoint[]> {
  const intervalStep = range === '1h' ? '5 minutes' : range === '24h' ? '1 hour' : '1 day';
  const lookback = range === '1h' ? '55 minutes' : range === '24h' ? '23 hours' : '6 days';
  const truncUnit = range === '1h' ? 'minute' : range === '24h' ? 'hour' : 'day';

  const rows =
    range === '1h'
      ? await client.$queryRaw<RawTimeBucketRow[]>`
          WITH buckets AS (
            SELECT generate_series(
              date_trunc('hour', NOW()) + floor(date_part('minute', NOW()) / 5) * interval '5 minutes' - interval '55 minutes',
              date_trunc('hour', NOW()) + floor(date_part('minute', NOW()) / 5) * interval '5 minutes',
              interval '5 minutes'
            ) AS bucket_ts
          ),
          b_agg AS (
            SELECT
              date_trunc('hour', occurred_at) + floor(date_part('minute', occurred_at) / 5) * interval '5 minutes' AS b_ts,
              COUNT(*)::bigint AS total_balls,
              COUNT(*) FILTER (WHERE commentary_status = 'COMPLETED' AND commentary_source = 'AI')::bigint AS ai_commentary,
              COUNT(*) FILTER (WHERE commentary_status = 'FALLBACK')::bigint AS fallback_commentary
            FROM balls
            WHERE occurred_at >= NOW() - interval '65 minutes'
            GROUP BY 1
          ),
          c_agg AS (
            SELECT
              date_trunc('hour', created_at) + floor(date_part('minute', created_at) / 5) * interval '5 minutes' AS b_ts,
              COUNT(*) FILTER (WHERE moderation_status = 'APPROVED' AND deleted_at IS NULL)::bigint AS chats
            FROM chat_messages
            WHERE created_at >= NOW() - interval '65 minutes'
            GROUP BY 1
          ),
          m_agg AS (
            SELECT
              date_trunc('hour', created_at) + floor(date_part('minute', created_at) / 5) * interval '5 minutes' AS b_ts,
              COUNT(*) FILTER (WHERE status = 'BLOCKED')::bigint AS blocked_chats
            FROM chat_moderation_logs
            WHERE created_at >= NOW() - interval '65 minutes'
            GROUP BY 1
          ),
          p_agg AS (
            SELECT
              date_trunc('hour', created_at) + floor(date_part('minute', created_at) / 5) * interval '5 minutes' AS b_ts,
              COUNT(*)::bigint AS predictions
            FROM predictions
            WHERE created_at >= NOW() - interval '65 minutes'
            GROUP BY 1
          ),
          a_agg AS (
            SELECT
              date_trunc('hour', created_at) + floor(date_part('minute', created_at) / 5) * interval '5 minutes' AS b_ts,
              COUNT(*)::bigint AS ai_questions
            FROM ask_query_logs
            WHERE created_at >= NOW() - interval '65 minutes'
            GROUP BY 1
          )
          SELECT
            buckets.bucket_ts,
            COALESCE(b_agg.total_balls, 0)::bigint AS balls,
            COALESCE(c_agg.chats, 0)::bigint AS chats,
            COALESCE(m_agg.blocked_chats, 0)::bigint AS blocked_chats,
            COALESCE(p_agg.predictions, 0)::bigint AS predictions,
            COALESCE(a_agg.ai_questions, 0)::bigint AS ai_questions,
            COALESCE(b_agg.ai_commentary, 0)::bigint AS ai_completed_commentary,
            COALESCE(b_agg.fallback_commentary, 0)::bigint AS ai_fallback_commentary
          FROM buckets
          LEFT JOIN b_agg ON b_agg.b_ts = buckets.bucket_ts
          LEFT JOIN c_agg ON c_agg.b_ts = buckets.bucket_ts
          LEFT JOIN m_agg ON m_agg.b_ts = buckets.bucket_ts
          LEFT JOIN p_agg ON p_agg.b_ts = buckets.bucket_ts
          LEFT JOIN a_agg ON a_agg.b_ts = buckets.bucket_ts
          ORDER BY buckets.bucket_ts ASC
        `
      : await client.$queryRaw<RawTimeBucketRow[]>`
          WITH buckets AS (
            SELECT generate_series(
              date_trunc(${truncUnit}, NOW()) - ${lookback}::interval,
              date_trunc(${truncUnit}, NOW()),
              ${intervalStep}::interval
            ) AS bucket_ts
          ),
          b_agg AS (
            SELECT
              date_trunc(${truncUnit}, occurred_at) AS b_ts,
              COUNT(*)::bigint AS total_balls,
              COUNT(*) FILTER (WHERE commentary_status = 'COMPLETED' AND commentary_source = 'AI')::bigint AS ai_commentary,
              COUNT(*) FILTER (WHERE commentary_status = 'FALLBACK')::bigint AS fallback_commentary
            FROM balls
            WHERE occurred_at >= date_trunc(${truncUnit}, NOW()) - ${lookback}::interval
            GROUP BY 1
          ),
          c_agg AS (
            SELECT
              date_trunc(${truncUnit}, created_at) AS b_ts,
              COUNT(*) FILTER (WHERE moderation_status = 'APPROVED' AND deleted_at IS NULL)::bigint AS chats
            FROM chat_messages
            WHERE created_at >= date_trunc(${truncUnit}, NOW()) - ${lookback}::interval
            GROUP BY 1
          ),
          m_agg AS (
            SELECT
              date_trunc(${truncUnit}, created_at) AS b_ts,
              COUNT(*) FILTER (WHERE status = 'BLOCKED')::bigint AS blocked_chats
            FROM chat_moderation_logs
            WHERE created_at >= date_trunc(${truncUnit}, NOW()) - ${lookback}::interval
            GROUP BY 1
          ),
          p_agg AS (
            SELECT
              date_trunc(${truncUnit}, created_at) AS b_ts,
              COUNT(*)::bigint AS predictions
            FROM predictions
            WHERE created_at >= date_trunc(${truncUnit}, NOW()) - ${lookback}::interval
            GROUP BY 1
          ),
          a_agg AS (
            SELECT
              date_trunc(${truncUnit}, created_at) AS b_ts,
              COUNT(*)::bigint AS ai_questions
            FROM ask_query_logs
            WHERE created_at >= date_trunc(${truncUnit}, NOW()) - ${lookback}::interval
            GROUP BY 1
          )
          SELECT
            buckets.bucket_ts,
            COALESCE(b_agg.total_balls, 0)::bigint AS balls,
            COALESCE(c_agg.chats, 0)::bigint AS chats,
            COALESCE(m_agg.blocked_chats, 0)::bigint AS blocked_chats,
            COALESCE(p_agg.predictions, 0)::bigint AS predictions,
            COALESCE(a_agg.ai_questions, 0)::bigint AS ai_questions,
            COALESCE(b_agg.ai_commentary, 0)::bigint AS ai_completed_commentary,
            COALESCE(b_agg.fallback_commentary, 0)::bigint AS ai_fallback_commentary
          FROM buckets
          LEFT JOIN b_agg ON b_agg.b_ts = buckets.bucket_ts
          LEFT JOIN c_agg ON c_agg.b_ts = buckets.bucket_ts
          LEFT JOIN m_agg ON m_agg.b_ts = buckets.bucket_ts
          LEFT JOIN p_agg ON p_agg.b_ts = buckets.bucket_ts
          LEFT JOIN a_agg ON a_agg.b_ts = buckets.bucket_ts
          ORDER BY buckets.bucket_ts ASC
        `;

  return rows.map((row) => ({
    bucket: row.bucket_ts.toISOString(),
    label: formatBucketLabel(row.bucket_ts, range),
    balls: Number(row.balls),
    chats: Number(row.chats),
    blockedChats: Number(row.blocked_chats),
    predictions: Number(row.predictions),
    aiQuestions: Number(row.ai_questions),
    aiCompletedCommentary: Number(row.ai_completed_commentary),
    aiFallbackCommentary: Number(row.ai_fallback_commentary),
  }));
}

export async function getAdminMatchSummaries(
  client: DbClient = prisma,
): Promise<AdminLiveMatchSummary[]> {
  const matches = await client.match.findMany({
    include: {
      teamA: { select: { id: true, name: true, shortName: true } },
      teamB: { select: { id: true, name: true, shortName: true } },
      currentCycle: {
        include: {
          innings: {
            orderBy: { inningsNumber: 'desc' },
          },
        },
      },
    },
    orderBy: [{ isDemo: 'desc' }, { updatedAt: 'desc' }],
  });

  if (matches.length === 0) {
    return [];
  }

  const matchIds = matches.map((m) => m.id);
  const [lastBalls, chatCounts, predictionCounts] = await Promise.all([
    client.ball.groupBy({
      by: ['matchId'],
      where: { matchId: { in: matchIds } },
      _max: { occurredAt: true },
    }),
    client.chatMessage.groupBy({
      by: ['matchId'],
      where: { matchId: { in: matchIds }, moderationStatus: 'APPROVED', deletedAt: null },
      _count: { id: true },
    }),
    client.$queryRaw<Array<{ match_id: string; cnt: bigint }>>`
      SELECT o.match_id, COUNT(*)::bigint AS cnt
      FROM predictions p
      JOIN overs o ON o.id = p.over_id
      WHERE o.match_id = ANY(${matchIds}::text[])
      GROUP BY o.match_id
    `,
  ]);

  const lastBallMap = new Map(lastBalls.map((r) => [r.matchId, r._max.occurredAt ?? null]));
  const chatCountMap = new Map(chatCounts.map((r) => [r.matchId, r._count.id]));
  const predCountMap = new Map(predictionCounts.map((r) => [r.match_id, Number(r.cnt)]));
  const nowMs = Date.now();

  return matches.map((m) => {
    const cycle = m.currentCycle;
    const liveInnings =
      cycle?.innings.find((inn) => inn.status === 'LIVE') ?? cycle?.innings[0] ?? null;
    const teams = new Map([
      [m.teamA.id, m.teamA],
      [m.teamB.id, m.teamB],
    ]);
    const battingTeam = liveInnings ? (teams.get(liveInnings.battingTeamId) ?? m.teamA) : m.teamA;
    const bowlingTeam = liveInnings ? (teams.get(liveInnings.bowlingTeamId) ?? m.teamB) : m.teamB;
    const lastBallAt = lastBallMap.get(m.id) ?? null;
    const lagSeconds = lastBallAt
      ? Math.max(0, Math.round((nowMs - lastBallAt.getTime()) / 1000))
      : null;

    let score: AdminLiveMatchSummary['score'] = null;
    if (liveInnings) {
      const completedOvers = Math.floor(liveInnings.legalBalls / m.ballsPerOver);
      const remBalls = liveInnings.legalBalls % m.ballsPerOver;
      const runRate =
        liveInnings.legalBalls > 0
          ? Number(((liveInnings.totalRuns * m.ballsPerOver) / liveInnings.legalBalls).toFixed(2))
          : 0;
      score = {
        runs: liveInnings.totalRuns,
        wickets: liveInnings.wickets,
        overs: `${completedOvers}.${remBalls}`,
        runRate,
      };
    }

    return {
      id: m.id,
      title: m.title,
      isDemo: m.isDemo,
      status: toApiMatchStatus(m.status),
      currentSeq: toSafeSeqNumber(m.currentSeq),
      cycleNumber: cycle?.cycleNumber ?? 1,
      inningsNumber: liveInnings?.inningsNumber ?? 1,
      battingTeam,
      bowlingTeam,
      score,
      lastBallAt: lastBallAt ? lastBallAt.toISOString() : null,
      simulatorLagSeconds: lagSeconds,
      totalChatMessages: chatCountMap.get(m.id) ?? 0,
      totalPredictions: predCountMap.get(m.id) ?? 0,
    };
  });
}

export async function getAdminOverviewDbData(
  range: AdminTimeRange,
  client: DbClient = prisma,
): Promise<{
  kpis: Omit<AdminOverviewKpis, 'activeWebSocketConnections'>;
  matches: AdminLiveMatchSummary[];
  analyticsSeries: AdminTimeSeriesPoint[];
  recentActivity: AdminRecentActivityItem[];
  outboxStats: { pending: number; failed: number };
  aiBallStats: { total: number; aiCompleted: number; fallback: number; failed: number };
}> {
  const [
    totalUsers,
    activeUsers,
    suspendedUsers,
    activeMatches,
    totalDeliveriesLogged,
    aiCompletedBalls,
    fallbackBalls,
    failedBalls,
    totalVisibleChats,
    rejectedChatsTable,
    blockedModLogs,
    totalPredictions,
    pendingOutbox,
    failedOutbox,
    matches,
    analyticsSeries,
    recentAudits,
    recentCycles,
    recentSummaries,
  ] = await Promise.all([
    client.user.count(),
    client.user.count({ where: { isActive: true } }),
    client.user.count({ where: { isActive: false } }),
    client.match.count({ where: { status: 'LIVE' } }),
    client.ball.count(),
    client.ball.count({ where: { commentaryStatus: 'COMPLETED', commentarySource: 'AI' } }),
    client.ball.count({ where: { commentaryStatus: 'FALLBACK' } }),
    client.ball.count({ where: { commentaryStatus: 'FAILED' } }),
    client.chatMessage.count({ where: { moderationStatus: 'APPROVED', deletedAt: null } }),
    client.chatMessage.count({ where: { moderationStatus: 'REJECTED' } }),
    client.chatModerationLog.count({ where: { status: 'BLOCKED' } }),
    client.prediction.count(),
    client.outboxEvent.count({ where: { status: { in: ['PENDING', 'PROCESSING'] } } }),
    client.outboxEvent.count({ where: { status: 'FAILED' } }),
    getAdminMatchSummaries(client),
    getAdminAnalyticsSeries(range, client),
    client.adminAuditLog.findMany({
      take: 8,
      orderBy: { createdAt: 'desc' },
      include: { admin: { select: { name: true } } },
    }),
    client.matchCycle.findMany({
      take: 5,
      where: { status: { in: ['LIVE', 'COMPLETED'] } },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        matchId: true,
        cycleNumber: true,
        status: true,
        resultDescription: true,
        updatedAt: true,
      },
    }),
    client.inningsSummary.findMany({
      take: 5,
      where: { generatedAt: { not: null } },
      orderBy: { generatedAt: 'desc' },
      include: {
        innings: {
          select: { matchId: true, inningsNumber: true, totalRuns: true, wickets: true },
        },
      },
    }),
  ]);

  const coveragePct =
    totalDeliveriesLogged > 0
      ? Number(((aiCompletedBalls / totalDeliveriesLogged) * 100).toFixed(1))
      : 100;

  const activityItems: AdminRecentActivityItem[] = [
    ...recentAudits.map((a) => ({
      id: `audit:${a.id}`,
      kind: 'AUDIT' as const,
      title: a.action.replace(/_/g, ' '),
      detail: `${a.targetType}${a.targetId ? ` (${a.targetId})` : ''}${a.reason ? ` — ${a.reason}` : ''}`,
      status: a.status,
      actorName: a.admin.name,
      createdAt: a.createdAt.toISOString(),
    })),
    ...recentCycles.map((c) => ({
      id: `cycle:${c.id}`,
      kind: 'CYCLE' as const,
      title: `Match cycle #${c.cycleNumber} (${c.matchId})`,
      detail: c.resultDescription ?? `Cycle status: ${c.status}`,
      status: c.status,
      actorName: 'Simulator',
      createdAt: c.updatedAt.toISOString(),
    })),
    ...recentSummaries.map((s) => ({
      id: `summary:${s.id}`,
      kind: 'SUMMARY' as const,
      title: `Innings ${s.innings.inningsNumber} summary (${s.innings.matchId})`,
      detail: `Score ${s.innings.totalRuns}/${s.innings.wickets} • Source: ${s.source ?? 'UNKNOWN'}`,
      status: s.status,
      actorName: 'AI Worker',
      createdAt: (s.generatedAt ?? s.updatedAt).toISOString(),
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 12);

  return {
    kpis: {
      totalUsers,
      activeUsers,
      suspendedUsers,
      activeMatches,
      totalDeliveriesLogged,
      totalChatMessages: totalVisibleChats,
      blockedMessages: Math.max(rejectedChatsTable, blockedModLogs),
      totalPredictions,
      aiCommentaryCoveragePct: coveragePct,
    },
    matches,
    analyticsSeries,
    recentActivity: activityItems,
    outboxStats: { pending: pendingOutbox, failed: failedOutbox },
    aiBallStats: {
      total: totalDeliveriesLogged,
      aiCompleted: aiCompletedBalls,
      fallback: fallbackBalls,
      failed: failedBalls,
    },
  };
}

export async function getAdminUsersList(
  params: {
    page: number;
    limit: number;
    search?: string;
    role: 'all' | 'fan' | 'admin';
    status: 'all' | 'active' | 'suspended';
    sortBy: 'createdAt' | 'lastLoginAt' | 'name' | 'predictions' | 'chats';
    sortDir: 'asc' | 'desc';
  },
  client: DbClient = prisma,
): Promise<AdminUsersListResponse> {
  const where: Prisma.UserWhereInput = {};

  if (params.search && params.search.trim().length > 0) {
    const q = params.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
    ];
  }
  if (params.role === 'fan') {
    where.role = 'FAN';
  } else if (params.role === 'admin') {
    where.role = 'ADMIN';
  }
  if (params.status === 'active') {
    where.isActive = true;
  } else if (params.status === 'suspended') {
    where.isActive = false;
  }

  let orderBy: Prisma.UserOrderByWithRelationInput[];
  switch (params.sortBy) {
    case 'lastLoginAt':
      orderBy = [{ lastLoginAt: { sort: params.sortDir, nulls: 'last' } }, { createdAt: 'desc' }];
      break;
    case 'name':
      orderBy = [{ name: params.sortDir }, { createdAt: 'desc' }];
      break;
    case 'predictions':
      orderBy = [{ predictions: { _count: params.sortDir } }, { createdAt: 'desc' }];
      break;
    case 'chats':
      orderBy = [{ chatMessages: { _count: params.sortDir } }, { createdAt: 'desc' }];
      break;
    default:
      orderBy = [{ createdAt: params.sortDir }];
      break;
  }

  const skip = (params.page - 1) * params.limit;

  const [totalUsers, activeFans, suspendedAccounts, adminCount, filteredTotal, rows] =
    await Promise.all([
      client.user.count(),
      client.user.count({ where: { role: 'FAN', isActive: true } }),
      client.user.count({ where: { isActive: false } }),
      client.user.count({ where: { role: 'ADMIN' } }),
      client.user.count({ where }),
      client.user.findMany({
        where,
        orderBy,
        skip,
        take: params.limit,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          lastLoginAt: true,
          _count: {
            select: {
              predictions: true,
              chatMessages: true,
            },
          },
        },
      }),
    ]);

  const userIds = rows.map((u) => u.id);
  const pointsRows =
    userIds.length > 0
      ? await client.prediction.groupBy({
          by: ['userId'],
          where: { userId: { in: userIds }, status: 'SCORED' },
          _sum: { points: true },
        })
      : [];
  const pointsMap = new Map(pointsRows.map((p) => [p.userId, p._sum?.points ?? 0]));

  return {
    kpis: {
      totalUsers,
      activeFans,
      suspendedAccounts,
      adminCount,
    },
    users: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: mapRole(u.role),
      isActive: u.isActive,
      createdAt: u.createdAt.toISOString(),
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      predictionCount: u._count.predictions,
      chatMessageCount: u._count.chatMessages,
      totalPoints: pointsMap.get(u.id) ?? 0,
    })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total: filteredTotal,
      totalPages: Math.max(1, Math.ceil(filteredTotal / params.limit)),
    },
  };
}

export async function getAdminUserDetail(
  userId: string,
  client: DbClient = prisma,
): Promise<AdminUserDetailResponse> {
  const user = await client.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      lastLoginAt: true,
      _count: {
        select: {
          predictions: true,
          chatMessages: true,
        },
      },
    },
  });

  if (!user) {
    throw new AdminRepositoryError(404, 'USER_NOT_FOUND', `User "${userId}" was not found`);
  }

  const [scoredAgg, correctHits, recentPredictions, recentChats, recentAudits] = await Promise.all([
    client.prediction.aggregate({
      where: { userId, status: 'SCORED' },
      _count: { id: true },
      _sum: { points: true },
    }),
    client.prediction.count({
      where: { userId, status: 'SCORED', points: { gt: 0 } },
    }),
    client.prediction.findMany({
      where: { userId },
      take: 12,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        bucket: true,
        status: true,
        points: true,
        createdAt: true,
        over: {
          select: {
            matchId: true,
            overNumber: true,
            innings: {
              select: {
                inningsNumber: true,
                cycle: { select: { cycleNumber: true } },
              },
            },
          },
        },
      },
    }),
    client.chatMessage.findMany({
      where: { userId },
      take: 12,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        matchId: true,
        chatSeq: true,
        text: true,
        moderationStatus: true,
        deletedAt: true,
        hiddenReason: true,
        createdAt: true,
      },
    }),
    client.adminAuditLog.findMany({
      where: { targetType: 'USER', targetId: userId },
      take: 12,
      orderBy: { createdAt: 'desc' },
      include: { admin: { select: { name: true } } },
    }),
  ]);

  const scoredCount = scoredAgg._count.id;
  const accuracyPct = scoredCount > 0 ? Number(((correctHits / scoredCount) * 100).toFixed(1)) : 0;

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: mapRole(user.role),
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
      predictionCount: user._count.predictions,
      chatMessageCount: user._count.chatMessages,
      totalPoints: scoredAgg._sum?.points ?? 0,
      scoredPredictions: scoredCount,
      correctPredictions: correctHits,
      accuracyPct,
      recentPredictions: recentPredictions.map((p) => ({
        id: p.id,
        matchId: p.over.matchId,
        cycleNumber: p.over.innings.cycle.cycleNumber,
        inningsNumber: p.over.innings.inningsNumber,
        overNumber: p.over.overNumber,
        bucket: toApiPredictionBucket(p.bucket),
        status: p.status,
        pointsAwarded: p.points ?? 0,
        createdAt: p.createdAt.toISOString(),
      })),
      recentChats: recentChats.map((c) => ({
        id: c.id,
        matchId: c.matchId,
        chatSeq: toSafeSeqNumber(c.chatSeq),
        text: c.text,
        moderationStatus: c.moderationStatus,
        deletedAt: c.deletedAt ? c.deletedAt.toISOString() : null,
        hiddenReason: c.hiddenReason,
        createdAt: c.createdAt.toISOString(),
      })),
      recentAuditActions: recentAudits.map((a) => ({
        id: a.id,
        action: a.action,
        reason: a.reason,
        adminName: a.admin.name,
        createdAt: a.createdAt.toISOString(),
      })),
    },
  };
}

export async function updateUserActiveStatusTransactional(params: {
  targetUserId: string;
  adminId: string;
  isActive: boolean;
  reason?: string;
  client?: DbClient;
}): Promise<AdminUpdateUserStatusResponse> {
  return runInTransaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: params.targetUserId },
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });

    if (!target) {
      throw new AdminRepositoryError(
        404,
        'USER_NOT_FOUND',
        `User "${params.targetUserId}" was not found`,
      );
    }

    if (params.targetUserId === params.adminId && !params.isActive) {
      throw new AdminRepositoryError(
        400,
        'SELF_SUSPENSION_FORBIDDEN',
        'Administrators cannot suspend their own account.',
      );
    }

    if (target.role === 'ADMIN' && !params.isActive) {
      throw new AdminRepositoryError(
        403,
        'ADMIN_SUSPENSION_FORBIDDEN',
        'Other administrator accounts cannot be suspended via this console.',
      );
    }

    const updated = await tx.user.update({
      where: { id: target.id },
      data: { isActive: params.isActive },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        updatedAt: true,
      },
    });

    const audit = await recordAdminAuditLog({
      adminId: params.adminId,
      action: params.isActive ? 'USER_REACTIVATED' : 'USER_SUSPENDED',
      targetType: 'USER',
      targetId: updated.id,
      reason: params.reason ?? (params.isActive ? 'Account reactivated by administrator' : null),
      metadata: {
        previousIsActive: target.isActive,
        newIsActive: updated.isActive,
        targetEmail: target.email,
      },
      client: tx,
    });

    if (!params.isActive) {
      await tx.refreshSession.updateMany({
        where: { userId: updated.id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'ACCOUNT_DISABLED' },
      });
    }

    return {
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: mapRole(updated.role),
        isActive: updated.isActive,
        updatedAt: updated.updatedAt.toISOString(),
      },
      auditLogId: audit.id,
    };
  }, params.client ?? prisma);
}

export async function getAdminChatMessages(
  params: {
    page: number;
    limit: number;
    matchId?: string;
    visibility: 'all' | 'visible' | 'hidden';
    search?: string;
    userId?: string;
  },
  client: DbClient = prisma,
): Promise<AdminChatMessagesResponse> {
  const where: Prisma.ChatMessageWhereInput = {};
  if (params.matchId) {
    where.matchId = params.matchId;
  }
  if (params.userId) {
    where.userId = params.userId;
  }
  if (params.visibility === 'visible') {
    where.deletedAt = null;
  } else if (params.visibility === 'hidden') {
    where.deletedAt = { not: null };
  }
  if (params.search && params.search.trim().length > 0) {
    const q = params.search.trim();
    where.OR = [
      { text: { contains: q, mode: 'insensitive' } },
      { user: { name: { contains: q, mode: 'insensitive' } } },
    ];
  }

  const skip = (params.page - 1) * params.limit;
  const [total, rows] = await Promise.all([
    client.chatMessage.count({ where }),
    client.chatMessage.findMany({
      where,
      skip,
      take: params.limit,
      orderBy: [{ createdAt: 'desc' }, { chatSeq: 'desc' }],
      select: {
        id: true,
        matchId: true,
        chatSeq: true,
        text: true,
        moderationStatus: true,
        moderationCategory: true,
        deletedAt: true,
        hiddenAt: true,
        hiddenReason: true,
        createdAt: true,
        hiddenByAdmin: { select: { name: true } },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
      },
    }),
  ]);

  return {
    messages: rows.map((row): AdminChatMessageItem => ({
      id: row.id,
      matchId: row.matchId,
      chatSeq: toSafeSeqNumber(row.chatSeq),
      text: row.text,
      moderationStatus: row.moderationStatus,
      moderationCategory: row.moderationCategory,
      isHidden: row.deletedAt !== null,
      hiddenAt: (row.hiddenAt ?? row.deletedAt)?.toISOString() ?? null,
      hiddenReason: row.hiddenReason,
      hiddenByAdminName: row.hiddenByAdmin?.name ?? null,
      createdAt: row.createdAt.toISOString(),
      user: {
        id: row.user.id,
        name: row.user.name,
        email: row.user.email,
        role: mapRole(row.user.role),
        isActive: row.user.isActive,
      },
    })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getAdminChatModerationStats(
  client: DbClient = prisma,
): Promise<AdminChatModerationResponse> {
  const [visibleMessages, hiddenMessages, logStats, categories] = await Promise.all([
    client.chatMessage.count({ where: { moderationStatus: 'APPROVED', deletedAt: null } }),
    client.chatMessage.count({ where: { deletedAt: { not: null } } }),
    client.chatModerationLog.groupBy({
      by: ['status'],
      _count: { _all: true },
      _avg: { latencyMs: true },
    }),
    client.chatModerationLog.groupBy({
      by: ['category'],
      where: { category: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { category: 'desc' } },
      take: 10,
    }),
  ]);

  const byStatus = new Map(logStats.map((s) => [s.status, s._count._all]));
  const totalRequests = logStats.reduce((sum, s) => sum + s._count._all, 0);
  const latencySum = logStats.reduce((sum, s) => sum + (s._avg.latencyMs ?? 0) * s._count._all, 0);
  const avgLatencyMs = totalRequests > 0 ? Number((latencySum / totalRequests).toFixed(1)) : 0;

  return {
    kpis: {
      totalVisibleMessages: visibleMessages,
      hiddenMessages,
      moderationRequests: totalRequests,
      approvedModeration: byStatus.get('APPROVED') ?? visibleMessages,
      blockedModeration: byStatus.get('BLOCKED') ?? 0,
      rateLimitedAttempts: byStatus.get('RATE_LIMITED') ?? 0,
      moderationFailures: byStatus.get('PROVIDER_FAILED') ?? 0,
      avgLatencyMs,
    },
    categoryBreakdown: categories.map((c) => ({
      category: c.category ?? 'UNKNOWN',
      count: c._count._all,
    })),
    processMetricsNote:
      'Aggregated across PostgreSQL chat records and cross-instance moderation telemetry (excluding raw blocked message text).',
  };
}

export async function hideChatMessageTransactional(params: {
  messageId: string;
  adminId: string;
  reason: string;
  client?: DbClient;
}): Promise<AdminHideChatMessageResponse> {
  return runInTransaction(async (tx) => {
    const existing = await tx.chatMessage.findUnique({
      where: { id: params.messageId },
      select: {
        id: true,
        matchId: true,
        userId: true,
        deletedAt: true,
        hiddenAt: true,
        hiddenReason: true,
      },
    });

    if (!existing) {
      throw new AdminRepositoryError(
        404,
        'CHAT_MESSAGE_NOT_FOUND',
        `Chat message "${params.messageId}" was not found`,
      );
    }

    const now = new Date();
    const updated =
      existing.deletedAt === null
        ? await tx.chatMessage.update({
            where: { id: existing.id },
            data: {
              deletedAt: now,
              hiddenAt: now,
              hiddenByAdminId: params.adminId,
              hiddenReason: params.reason,
            },
            select: {
              id: true,
              matchId: true,
              hiddenAt: true,
              deletedAt: true,
              hiddenReason: true,
            },
          })
        : existing;

    const effectiveHiddenAt = (updated.hiddenAt ?? updated.deletedAt ?? now).toISOString();

    if (existing.deletedAt === null) {
      await tx.outboxEvent.upsert({
        where: { idempotencyKey: `chat-hidden:${existing.id}` },
        update: {},
        create: {
          matchId: existing.matchId,
          eventType: 'CHAT_MESSAGE_HIDDEN',
          aggregateId: existing.id,
          idempotencyKey: `chat-hidden:${existing.id}`,
          payload: {
            messageId: existing.id,
            matchId: existing.matchId,
            hiddenAt: effectiveHiddenAt,
          },
        },
      });
    }

    const audit = await recordAdminAuditLog({
      adminId: params.adminId,
      action: 'CHAT_MESSAGE_HIDDEN',
      targetType: 'CHAT_MESSAGE',
      targetId: existing.id,
      reason: params.reason,
      metadata: {
        matchId: existing.matchId,
        targetUserId: existing.userId,
      },
      client: tx,
    });

    return {
      message: {
        id: updated.id,
        matchId: updated.matchId,
        isHidden: true,
        hiddenAt: effectiveHiddenAt,
        hiddenReason: updated.hiddenReason ?? params.reason,
      },
      auditLogId: audit.id,
    };
  }, params.client ?? prisma);
}

export async function getAdminPredictionsOverview(
  matchId: string,
  cycleNumber?: number,
  client: DbClient = prisma,
): Promise<AdminPredictionsOverviewResponse> {
  const match = await client.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      currentCycle: { select: { cycleNumber: true } },
    },
  });

  if (!match) {
    throw new AdminRepositoryError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
  }

  const effectiveCycle = cycleNumber ?? match.currentCycle?.cycleNumber;
  const whereClause: Prisma.PredictionWhereInput = {
    over: {
      matchId,
      ...(effectiveCycle ? { innings: { cycle: { cycleNumber: effectiveCycle } } } : {}),
    },
  };

  const [
    statusCounts,
    bucketCounts,
    exactHits,
    adjacentHits,
    pointsAgg,
    uniqueUsers,
    leaderboardGroups,
  ] = await Promise.all([
    client.prediction.groupBy({
      by: ['status'],
      where: whereClause,
      _count: { id: true },
    }),
    client.prediction.groupBy({
      by: ['bucket'],
      where: whereClause,
      _count: { id: true },
    }),
    client.prediction.count({
      where: { ...whereClause, status: 'SCORED', points: 10 },
    }),
    client.prediction.count({
      where: { ...whereClause, status: 'SCORED', points: 3 },
    }),
    client.prediction.aggregate({
      where: { ...whereClause, status: 'SCORED' },
      _sum: { points: true },
    }),
    client.prediction.groupBy({
      by: ['userId'],
      where: whereClause,
    }),
    client.prediction.groupBy({
      by: ['userId'],
      where: { ...whereClause, status: 'SCORED' },
      _sum: { points: true },
      _count: { id: true },
      orderBy: [{ _sum: { points: 'desc' } }, { _count: { userId: 'desc' } }],
      take: 25,
    }),
  ]);

  const statusMap = new Map(statusCounts.map((s) => [s.status, s._count?.id ?? 0]));
  const submitted = statusMap.get('SUBMITTED') ?? 0;
  const locked = statusMap.get('LOCKED') ?? 0;
  const scored = statusMap.get('SCORED') ?? 0;
  const voidCount = statusMap.get('VOID') ?? 0;

  const bucketMap = new Map<PredictionBucket, number>([
    ['0-5', 0],
    ['6-10', 0],
    ['11+', 0],
  ]);
  for (const b of bucketCounts) {
    bucketMap.set(toApiPredictionBucket(b.bucket), b._count?.id ?? 0);
  }

  const lbUserIds = leaderboardGroups.map((g) => g.userId);
  const [lbUsers, lbHits] =
    lbUserIds.length > 0
      ? await Promise.all([
          client.user.findMany({
            where: { id: { in: lbUserIds } },
            select: { id: true, name: true },
          }),
          client.prediction.findMany({
            where: {
              ...whereClause,
              userId: { in: lbUserIds },
              status: 'SCORED',
              points: { gt: 0 },
            },
            select: { userId: true, points: true },
          }),
        ])
      : [[], []];

  const userNameMap = new Map(lbUsers.map((u) => [u.id, u.name]));
  const exactMap = new Map<string, number>();
  const adjMap = new Map<string, number>();
  for (const hit of lbHits) {
    if (hit.points === 10) {
      exactMap.set(hit.userId, (exactMap.get(hit.userId) ?? 0) + 1);
    } else if (hit.points === 3) {
      adjMap.set(hit.userId, (adjMap.get(hit.userId) ?? 0) + 1);
    }
  }

  return {
    matchId,
    kpis: {
      totalPredictions: submitted + locked + scored + voidCount,
      submittedCount: submitted,
      lockedCount: locked,
      scoredCount: scored,
      voidCount,
      exactHits,
      adjacentHits,
      totalPointsAwarded: pointsAgg._sum?.points ?? 0,
      activePredictors: uniqueUsers.length,
    },
    bucketDistribution: (['0-5', '6-10', '11+'] as PredictionBucket[]).map((bucket) => ({
      bucket,
      count: bucketMap.get(bucket) ?? 0,
    })),
    leaderboard: leaderboardGroups.map((g, idx) => {
      const exact = exactMap.get(g.userId) ?? 0;
      const adj = adjMap.get(g.userId) ?? 0;
      const scoredCnt = g._count?.id ?? 0;
      return {
        rank: idx + 1,
        userId: g.userId,
        userName: userNameMap.get(g.userId) ?? 'Fan',
        totalPoints: g._sum?.points ?? 0,
        scoredPredictions: scoredCnt,
        exactHits: exact,
        adjacentHits: adj,
        accuracyPct: scoredCnt > 0 ? Number((((exact + adj) / scoredCnt) * 100).toFixed(1)) : 0,
      };
    }),
  };
}

export async function getAdminPredictionsList(
  params: {
    matchId: string;
    cycle?: number;
    innings?: number;
    over?: number;
    status: 'all' | 'SUBMITTED' | 'LOCKED' | 'SCORED' | 'VOID';
    bucket: 'all' | '0-5' | '6-10' | '11+';
    search?: string;
    page: number;
    limit: number;
  },
  client: DbClient = prisma,
): Promise<AdminPredictionsListResponse> {
  const overFilter: Prisma.OverWhereInput = {
    matchId: params.matchId,
    ...(params.over !== undefined ? { overNumber: params.over } : {}),
    ...(params.innings !== undefined || params.cycle !== undefined
      ? {
          innings: {
            ...(params.innings !== undefined ? { inningsNumber: params.innings } : {}),
            ...(params.cycle !== undefined ? { cycle: { cycleNumber: params.cycle } } : {}),
          },
        }
      : {}),
  };

  const where: Prisma.PredictionWhereInput = { over: overFilter };
  if (params.status !== 'all') where.status = params.status;
  if (params.bucket !== 'all') {
    where.bucket =
      params.bucket === '0-5'
        ? 'ZERO_TO_FIVE'
        : params.bucket === '6-10'
          ? 'SIX_TO_TEN'
          : 'ELEVEN_PLUS';
  }
  if (params.search && params.search.trim().length > 0) {
    const q = params.search.trim();
    where.user = {
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ],
    };
  }

  const skip = (params.page - 1) * params.limit;
  const [total, rows] = await Promise.all([
    client.prediction.count({ where }),
    client.prediction.findMany({
      where,
      skip,
      take: params.limit,
      orderBy: [{ createdAt: 'desc' }],
      include: {
        over: {
          select: {
            matchId: true,
            overNumber: true,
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
        user: { select: { id: true, name: true, email: true, isActive: true } },
      },
    }),
  ]);

  return {
    predictions: rows.map((row) => ({
      id: row.id,
      matchId: row.over.matchId,
      cycleNumber: row.over.innings.cycle.cycleNumber,
      inningsNumber: row.over.innings.inningsNumber,
      overNumber: row.over.overNumber,
      bucket: toApiPredictionBucket(row.bucket),
      actualBucket: row.over.actualBucket ? toApiPredictionBucket(row.over.actualBucket) : null,
      actualRuns: row.status === 'SCORED' || row.status === 'VOID' ? row.over.totalRuns : null,
      status: row.status,
      pointsAwarded: row.points ?? 0,
      user: {
        id: row.user.id,
        name: row.user.name,
        email: row.user.email,
        isActive: row.user.isActive,
      },
      createdAt: row.createdAt.toISOString(),
      scoredAt: row.scoredAt ? row.scoredAt.toISOString() : null,
    })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getAdminOversList(
  matchId: string,
  cycleNumber?: number,
  client: DbClient = prisma,
): Promise<AdminOversListResponse> {
  const match = await client.match.findUnique({
    where: { id: matchId },
    select: { currentCycle: { select: { id: true, cycleNumber: true } } },
  });

  if (!match) {
    throw new AdminRepositoryError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found`);
  }

  const targetCycle = cycleNumber
    ? await client.matchCycle.findUnique({
        where: { matchId_cycleNumber: { matchId, cycleNumber } },
        select: { id: true, cycleNumber: true },
      })
    : match.currentCycle;

  if (!targetCycle) {
    return { matchId, cycleNumber: cycleNumber ?? 1, overs: [] };
  }

  const overs = await client.over.findMany({
    where: {
      matchId,
      innings: { cycleId: targetCycle.id },
    },
    include: {
      innings: { select: { inningsNumber: true } },
      _count: { select: { predictions: true } },
    },
    orderBy: [{ innings: { inningsNumber: 'asc' } }, { overNumber: 'asc' }],
  });

  return {
    matchId,
    cycleNumber: targetCycle.cycleNumber,
    overs: overs.map((o) => ({
      overId: o.id,
      inningsNumber: o.innings.inningsNumber,
      overNumber: o.overNumber,
      status: o.status,
      totalRuns: o.totalRuns,
      wickets: o.wickets,
      legalBalls: o.legalBalls,
      actualBucket: o.actualBucket ? toApiPredictionBucket(o.actualBucket) : null,
      predictionCount: o._count.predictions,
      predictionsScoredAt: o.predictionsScoredAt ? o.predictionsScoredAt.toISOString() : null,
    })),
  };
}

export async function getAdminAskOverview(
  inMemoryProcessStats: Record<string, unknown>,
  client: DbClient = prisma,
): Promise<AdminAskOverviewMetrics> {
  const [statusGroups, sourceGroups, intentGroups, sums] = await Promise.all([
    client.askQueryLog.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
    client.askQueryLog.groupBy({
      by: ['source'],
      _count: { _all: true },
    }),
    client.askQueryLog.groupBy({
      by: ['intent'],
      _count: { _all: true },
      orderBy: { _count: { intent: 'desc' } },
      take: 10,
    }),
    client.askQueryLog.aggregate({
      _count: { _all: true },
      _avg: { latencyMs: true },
      _sum: { inputTokens: true, outputTokens: true },
    }),
  ]);

  const byStatus = new Map(statusGroups.map((s) => [s.status, s._count._all]));
  const bySource = new Map(sourceGroups.map((s) => [s.source, s._count._all]));

  return {
    persistedTotals: {
      totalQuestions: sums._count._all,
      answeredCount: byStatus.get('ANSWERED') ?? 0,
      unsupportedCount: byStatus.get('UNSUPPORTED') ?? 0,
      clarificationCount: byStatus.get('CLARIFICATION') ?? 0,
      guardrailFailedCount: byStatus.get('GUARDRAIL_FAILED') ?? 0,
      providerFailedCount: byStatus.get('PROVIDER_FAILED') ?? 0,
      rateLimitedCount: byStatus.get('RATE_LIMITED') ?? 0,
      groqCount: bySource.get('GROQ') ?? 0,
      fallbackCount: bySource.get('FALLBACK') ?? 0,
      cacheCount: bySource.get('CACHE') ?? 0,
      avgLatencyMs: Number((sums._avg.latencyMs ?? 0).toFixed(1)),
      totalInputTokens: sums._sum.inputTokens ?? 0,
      totalOutputTokens: sums._sum.outputTokens ?? 0,
    },
    intentBreakdown: intentGroups.map((g) => ({
      intent: g.intent,
      count: g._count._all,
    })),
    processMetricsNote:
      'Aggregated from cross-instance PostgreSQL Ask telemetry (intent, latency, tokens, outcome only — raw user questions are excluded).',
    inMemoryProcessStats,
  };
}

export async function getAdminAuditLogs(
  params: {
    page: number;
    limit: number;
    action?: string;
    adminId?: string;
    targetType?: string;
    dateFrom?: Date;
    dateTo?: Date;
  },
  client: DbClient = prisma,
): Promise<AdminAuditLogsResponse> {
  const where: Prisma.AdminAuditLogWhereInput = {};
  if (params.action) {
    where.action = params.action;
  }
  if (params.adminId) {
    where.adminId = params.adminId;
  }
  if (params.targetType) {
    where.targetType = params.targetType;
  }
  if (params.dateFrom || params.dateTo) {
    where.createdAt = {
      ...(params.dateFrom ? { gte: params.dateFrom } : {}),
      ...(params.dateTo ? { lte: params.dateTo } : {}),
    };
  }

  const skip = (params.page - 1) * params.limit;
  const [total, rows] = await Promise.all([
    client.adminAuditLog.count({ where }),
    client.adminAuditLog.findMany({
      where,
      skip,
      take: params.limit,
      orderBy: [{ createdAt: 'desc' }],
      include: {
        admin: { select: { name: true, email: true } },
      },
    }),
  ]);

  return {
    logs: rows.map((row): AdminAuditLogEntry => ({
      id: row.id,
      adminId: row.adminId,
      adminName: row.admin.name,
      adminEmail: row.admin.email,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      status: row.status,
      metadata:
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : null,
      createdAt: row.createdAt.toISOString(),
    })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}
