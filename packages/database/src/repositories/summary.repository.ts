import type { CompletedInningsSummarySource } from '@krikbuzz/ai';
import type { EngineExtraType, EnginePlayer, EngineWicketType } from '@krikbuzz/cricket-engine';
import type { SummaryStatus } from '@prisma/client';
import { prisma } from '../client.js';
import { toSafeSeqNumber } from '../utils/serialization.js';
import { runInTransaction, type DbClient } from '../utils/transaction.js';

export interface SummaryQueryRow {
  matchId: string;
  cycle: number;
  inningsNumber: 1 | 2;
  inningsId: string;
  teamName: string;
  teamShortName: string;
  bowlingTeamName: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  ballsPerOver: number;
  status: SummaryStatus;
  source: 'AI' | 'TEMPLATE' | null;
  version: number;
  summary: string | null;
  highlights: string[];
  sourceSeq: number | null;
  modelName: string | null;
  generatedAt: Date | null;
}

export interface InningsSummaryRecoveryItem {
  inningsId: string;
  matchId: string;
  cycleNumber: number;
  inningsNumber: number;
  currentStatus: SummaryStatus | null;
}

export async function resolveInningsIdForSummaryRequest(
  params: { matchId: string; cycleNumber: number; inningsNumber: number },
  client: DbClient = prisma,
): Promise<string | null> {
  const row = await client.innings.findFirst({
    where: {
      matchId: params.matchId,
      inningsNumber: params.inningsNumber,
      cycle: {
        cycleNumber: params.cycleNumber,
      },
    },
    select: { id: true },
  });
  return row?.id ?? null;
}

export async function loadCompletedInningsForSummary(
  inningsId: string,
  client: DbClient = prisma,
): Promise<CompletedInningsSummarySource | null> {
  const inn = await client.innings.findUnique({
    where: { id: inningsId },
    include: {
      battingTeam: { select: { id: true, name: true, shortName: true } },
      bowlingTeam: { select: { id: true, name: true, shortName: true } },
      cycle: {
        include: {
          match: {
            select: {
              id: true,
              oversPerInnings: true,
              ballsPerOver: true,
            },
          },
          matchPlayers: {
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
            orderBy: [{ battingPosition: 'asc' }],
          },
        },
      },
      overs: {
        where: { status: 'COMPLETED' },
        orderBy: { overNumber: 'asc' },
      },
      balls: {
        orderBy: { seq: 'asc' },
      },
    },
  });

  if (!inn || inn.status !== 'COMPLETED') {
    return null;
  }

  const overNumberById = new Map<string, number>();
  const allOvers = await client.over.findMany({
    where: { inningsId: inn.id },
    select: { id: true, overNumber: true },
  });
  for (const ov of allOvers) {
    overNumberById.set(ov.id, ov.overNumber);
  }

  const toEngine = (mp: (typeof inn.cycle.matchPlayers)[number]): EnginePlayer => ({
    id: mp.player.id,
    teamId: mp.player.teamId,
    name: mp.player.name,
    shortName: mp.player.shortName,
    role: mp.player.role,
    bowlingStyle: mp.player.bowlingStyle,
    battingPosition: mp.battingPosition,
    isCaptain: mp.isCaptain,
    isWicketKeeper: mp.isWicketKeeper,
  });

  const battingXI = inn.cycle.matchPlayers
    .filter((mp) => mp.teamId === inn.battingTeamId)
    .map(toEngine);
  const bowlingXI = inn.cycle.matchPlayers
    .filter((mp) => mp.teamId === inn.bowlingTeamId)
    .map(toEngine);

  const balls = inn.balls.map((b) => ({
    seq: toSafeSeqNumber(b.seq),
    overNumber: overNumberById.get(b.overId) ?? 1,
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
    boundaryType: (b.boundaryType as 'FOUR' | 'SIX' | null) ?? null,
    isWicket: b.isWicket,
    wicketType: b.wicketType as EngineWicketType | null,
    creditedToBowler: b.creditedToBowler,
    inningsRunsAfter: b.inningsRunsAfter,
    inningsWicketsAfter: b.inningsWicketsAfter,
    inningsLegalBallsAfter: b.inningsLegalBallsAfter,
  }));

  const lastSeq = balls.length > 0 ? balls[balls.length - 1]!.seq : null;

  return {
    matchId: inn.matchId,
    oversPerInnings: inn.cycle.match.oversPerInnings,
    ballsPerOver: inn.cycle.match.ballsPerOver,
    cycleId: inn.cycleId,
    cycleNumber: inn.cycle.cycleNumber,
    matchResultType: inn.cycle.resultType,
    matchResultDescription: inn.cycle.resultDescription,
    inningsId: inn.id,
    inningsNumber: inn.inningsNumber === 2 ? 2 : 1,
    battingTeamName: inn.battingTeam.name,
    battingTeamShortName: inn.battingTeam.shortName,
    bowlingTeamName: inn.bowlingTeam.name,
    bowlingTeamShortName: inn.bowlingTeam.shortName,
    runs: inn.totalRuns,
    wickets: inn.wickets,
    legalBalls: inn.legalBalls,
    extras: inn.wides + inn.noBalls + inn.byes + inn.legByes,
    target: inn.target,
    sourceSeq: lastSeq,
    battingXI,
    bowlingXI,
    completedOvers: inn.overs.map((o) => ({
      overNumber: o.overNumber,
      totalRuns: o.totalRuns,
      wickets: o.wickets,
    })),
    balls,
  };
}

export async function acquireInningsSummaryClaim(
  params: {
    inningsId: string;
    claimToken: string;
    leaseMs: number;
    allowUpgradeFallback?: boolean;
  },
  client: DbClient = prisma,
): Promise<'ACQUIRED' | 'ALREADY_COMPLETED' | 'ALREADY_CLAIMED'> {
  const leaseSeconds = Math.max(1, Math.ceil(params.leaseMs / 1000));

  const existing = await client.inningsSummary.findUnique({
    where: { inningsId: params.inningsId },
    select: { status: true, source: true },
  });

  if (existing?.status === 'COMPLETED' && existing.source === 'AI') {
    return 'ALREADY_COMPLETED';
  }
  if (existing?.status === 'FALLBACK' && !params.allowUpgradeFallback) {
    return 'ALREADY_CLAIMED';
  }

  // Upsert pending row safely, then acquire ownership-safe processing lease atomically
  await client.$executeRaw`
    INSERT INTO innings_summaries (
      id, innings_id, status, version, attempts, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(), ${params.inningsId}::uuid, 'PENDING', 0, 0, NOW(), NOW()
    )
    ON CONFLICT (innings_id) DO NOTHING
  `;

  const updated = await client.$executeRaw`
    UPDATE innings_summaries
    SET status = 'PROCESSING',
        processing_token = ${params.claimToken},
        processing_until = NOW() + make_interval(secs => ${leaseSeconds}),
        attempts = attempts + 1,
        updated_at = NOW()
    WHERE innings_id = ${params.inningsId}::uuid
      AND NOT (status = 'COMPLETED' AND source = 'AI')
      AND (
        status IN ('PENDING', 'FAILED', 'FALLBACK')
        OR (status = 'PROCESSING' AND (processing_until IS NULL OR processing_until <= NOW()))
      )
  `;

  if (Number(updated) > 0) {
    return 'ACQUIRED';
  }

  const recheck = await client.inningsSummary.findUnique({
    where: { inningsId: params.inningsId },
    select: { status: true, source: true },
  });
  return recheck?.status === 'COMPLETED' && recheck.source === 'AI'
    ? 'ALREADY_COMPLETED'
    : 'ALREADY_CLAIMED';
}

export async function persistAiInningsSummaryTransactional(
  params: {
    inningsId: string;
    claimToken: string;
    matchId: string;
    cycleNumber: number;
    inningsNumber: number;
    teamName: string;
    runs: number;
    wickets: number;
    overs: string;
    summary: string;
    highlights: [string, string, string];
    sourceSeq: number | null;
    sourceFacts: Record<string, unknown>;
    modelName: string;
    inputTokens: number | null;
    outputTokens: number | null;
    latencyMs: number;
  },
  client: DbClient = prisma,
): Promise<{ persisted: boolean; version: number }> {
  return runInTransaction(async (tx) => {
    const highlightsJson = JSON.stringify(params.highlights);
    const factsJson = JSON.stringify(params.sourceFacts);

    const rows = await tx.$queryRaw<Array<{ version: number; generated_at: Date }>>`
      UPDATE innings_summaries
      SET status = 'COMPLETED',
          source = 'AI',
          summary = ${params.summary},
          highlights = ${highlightsJson}::jsonb,
          source_seq = ${params.sourceSeq !== null ? BigInt(params.sourceSeq) : null},
          source_facts = ${factsJson}::jsonb,
          model_name = ${params.modelName},
          last_error_code = NULL,
          next_retry_at = NULL,
          processing_until = NULL,
          processing_token = NULL,
          input_tokens = ${params.inputTokens},
          output_tokens = ${params.outputTokens},
          latency_ms = ${params.latencyMs},
          version = version + 1,
          generated_at = NOW(),
          updated_at = NOW()
      WHERE innings_id = ${params.inningsId}::uuid
        AND processing_token = ${params.claimToken}
      RETURNING version, generated_at
    `;

    const updated = rows[0];
    if (!updated) {
      return { persisted: false, version: 0 };
    }

    const outboxKey = `${params.matchId}:cycle-${params.cycleNumber}:innings-${params.inningsNumber}:SUMMARY_GENERATED:v${updated.version}`;
    await tx.outboxEvent.create({
      data: {
        matchId: params.matchId,
        eventType: 'SUMMARY_GENERATED',
        aggregateId: params.inningsId,
        idempotencyKey: outboxKey,
        seq: params.sourceSeq !== null ? BigInt(params.sourceSeq) : null,
        payload: {
          type: 'summary',
          matchId: params.matchId,
          cycle: params.cycleNumber,
          innings: params.inningsNumber,
          inningsId: params.inningsId,
          version: updated.version,
          sourceSeq: params.sourceSeq,
          team: params.teamName,
          score: {
            runs: params.runs,
            wickets: params.wickets,
            overs: params.overs,
          },
          summary: params.summary,
          highlights: params.highlights,
          source: 'ai',
          status: 'COMPLETED',
          model: params.modelName,
          generatedAt: updated.generated_at.toISOString(),
        },
      },
    });

    return { persisted: true, version: updated.version };
  }, client);
}

export async function persistFallbackInningsSummaryTransactional(
  params: {
    inningsId: string;
    claimToken: string;
    matchId: string;
    cycleNumber: number;
    inningsNumber: number;
    teamName: string;
    runs: number;
    wickets: number;
    overs: string;
    summary: string;
    highlights: [string, string, string];
    sourceSeq: number | null;
    sourceFacts: Record<string, unknown>;
    errorCode: string;
    nextRetryAt: Date | null;
  },
  client: DbClient = prisma,
): Promise<{ persisted: boolean; version: number }> {
  return runInTransaction(async (tx) => {
    const highlightsJson = JSON.stringify(params.highlights);
    const factsJson = JSON.stringify(params.sourceFacts);

    // Never allow fallback completion to overwrite an already-persisted AI summary
    const rows = await tx.$queryRaw<Array<{ version: number; generated_at: Date }>>`
      UPDATE innings_summaries
      SET status = 'FALLBACK',
          source = 'TEMPLATE',
          summary = ${params.summary},
          highlights = ${highlightsJson}::jsonb,
          source_seq = ${params.sourceSeq !== null ? BigInt(params.sourceSeq) : null},
          source_facts = ${factsJson}::jsonb,
          model_name = 'deterministic-template',
          last_error_code = ${params.errorCode},
          next_retry_at = ${params.nextRetryAt},
          processing_until = NULL,
          processing_token = NULL,
          version = version + 1,
          generated_at = NOW(),
          updated_at = NOW()
      WHERE innings_id = ${params.inningsId}::uuid
        AND processing_token = ${params.claimToken}
        AND NOT (status = 'COMPLETED' AND source = 'AI')
      RETURNING version, generated_at
    `;

    const updated = rows[0];
    if (!updated) {
      return { persisted: false, version: 0 };
    }

    const outboxKey = `${params.matchId}:cycle-${params.cycleNumber}:innings-${params.inningsNumber}:SUMMARY_GENERATED:v${updated.version}`;
    await tx.outboxEvent.create({
      data: {
        matchId: params.matchId,
        eventType: 'SUMMARY_GENERATED',
        aggregateId: params.inningsId,
        idempotencyKey: outboxKey,
        seq: params.sourceSeq !== null ? BigInt(params.sourceSeq) : null,
        payload: {
          type: 'summary',
          matchId: params.matchId,
          cycle: params.cycleNumber,
          innings: params.inningsNumber,
          inningsId: params.inningsId,
          version: updated.version,
          sourceSeq: params.sourceSeq,
          team: params.teamName,
          score: {
            runs: params.runs,
            wickets: params.wickets,
            overs: params.overs,
          },
          summary: params.summary,
          highlights: params.highlights,
          source: 'template',
          status: 'FALLBACK',
          model: 'deterministic-template',
          generatedAt: updated.generated_at.toISOString(),
        },
      },
    });

    return { persisted: true, version: updated.version };
  }, client);
}

export async function releaseSummaryClaimOnFailure(
  params: {
    inningsId: string;
    claimToken: string;
    errorCode: string;
    nextRetryAt: Date;
  },
  client: DbClient = prisma,
): Promise<boolean> {
  const count = await client.$executeRaw`
    UPDATE innings_summaries
    SET status = CASE WHEN status = 'COMPLETED' OR status = 'FALLBACK' THEN status ELSE 'FAILED'::"SummaryStatus" END,
        last_error_code = ${params.errorCode},
        next_retry_at = ${params.nextRetryAt},
        processing_until = NULL,
        processing_token = NULL,
        updated_at = NOW()
    WHERE innings_id = ${params.inningsId}::uuid
      AND processing_token = ${params.claimToken}
  `;
  return Number(count) > 0;
}

function mapSummaryRecord(inn: {
  id: string;
  matchId: string;
  inningsNumber: number;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  battingTeam: { name: string; shortName: string };
  bowlingTeam: { name: string };
  cycle: { cycleNumber: number; match: { ballsPerOver: number } };
  summary: {
    status: SummaryStatus;
    source: 'AI' | 'TEMPLATE' | null;
    version: number;
    summary: string | null;
    highlights: unknown;
    sourceSeq: bigint | null;
    modelName: string | null;
    generatedAt: Date | null;
  } | null;
}): SummaryQueryRow {
  const highlights = Array.isArray(inn.summary?.highlights)
    ? inn.summary.highlights.filter((h): h is string => typeof h === 'string')
    : [];

  return {
    matchId: inn.matchId,
    cycle: inn.cycle.cycleNumber,
    inningsNumber: inn.inningsNumber === 2 ? 2 : 1,
    inningsId: inn.id,
    teamName: inn.battingTeam.name,
    teamShortName: inn.battingTeam.shortName,
    bowlingTeamName: inn.bowlingTeam.name,
    runs: inn.totalRuns,
    wickets: inn.wickets,
    legalBalls: inn.legalBalls,
    ballsPerOver: inn.cycle.match.ballsPerOver,
    status: inn.summary?.status ?? 'PENDING',
    source: inn.summary?.source ?? null,
    version: inn.summary?.version ?? 0,
    summary: inn.summary?.summary ?? null,
    highlights,
    sourceSeq:
      inn.summary?.sourceSeq !== null && inn.summary?.sourceSeq !== undefined
        ? toSafeSeqNumber(inn.summary.sourceSeq)
        : null,
    modelName: inn.summary?.modelName ?? null,
    generatedAt: inn.summary?.generatedAt ?? null,
  };
}

export async function findMatchSummaryRecord(
  params: { matchId: string; cycle?: number; innings?: number },
  client: DbClient = prisma,
): Promise<SummaryQueryRow | null> {
  const inn = await client.innings.findFirst({
    where: {
      matchId: params.matchId,
      status: 'COMPLETED',
      ...(params.innings ? { inningsNumber: params.innings } : {}),
      ...(params.cycle ? { cycle: { cycleNumber: params.cycle } } : {}),
    },
    orderBy: [{ cycle: { cycleNumber: 'desc' } }, { inningsNumber: 'desc' }],
    include: {
      battingTeam: { select: { name: true, shortName: true } },
      bowlingTeam: { select: { name: true } },
      cycle: {
        select: {
          cycleNumber: true,
          match: { select: { ballsPerOver: true } },
        },
      },
      summary: true,
    },
  });

  if (!inn) {
    return null;
  }
  return mapSummaryRecord(inn);
}

export async function findMatchSummariesHistory(
  params: { matchId: string; limit: number; offset: number },
  client: DbClient = prisma,
): Promise<{ items: SummaryQueryRow[]; total: number }> {
  const where = {
    matchId: params.matchId,
    status: 'COMPLETED' as const,
  };

  const [rows, total] = await Promise.all([
    client.innings.findMany({
      where,
      orderBy: [{ cycle: { cycleNumber: 'desc' } }, { inningsNumber: 'desc' }],
      take: params.limit,
      skip: params.offset,
      include: {
        battingTeam: { select: { name: true, shortName: true } },
        bowlingTeam: { select: { name: true } },
        cycle: {
          select: {
            cycleNumber: true,
            match: { select: { ballsPerOver: true } },
          },
        },
        summary: true,
      },
    }),
    client.innings.count({ where }),
  ]);

  return {
    items: rows.map(mapSummaryRecord),
    total,
  };
}

export async function findCompletedInningsNeedingSummaryRecovery(
  params: { matchId?: string; limit: number; includeFallback?: boolean },
  client: DbClient = prisma,
): Promise<InningsSummaryRecoveryItem[]> {
  const limit = Math.max(1, Math.min(params.limit, 100));
  const includeFallback = params.includeFallback ?? false;

  const rows = await client.innings.findMany({
    where: {
      ...(params.matchId ? { matchId: params.matchId } : {}),
      status: 'COMPLETED',
      OR: [
        { summary: { is: null } },
        {
          summary: {
            is: {
              status: {
                in: includeFallback ? ['PENDING', 'FAILED', 'FALLBACK'] : ['PENDING', 'FAILED'],
              },
              OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: new Date() } }],
            },
          },
        },
        {
          summary: {
            is: {
              status: 'PROCESSING',
              processingUntil: { lte: new Date() },
            },
          },
        },
      ],
    },
    orderBy: [{ completedAt: 'desc' }, { updatedAt: 'desc' }],
    take: limit,
    select: {
      id: true,
      matchId: true,
      inningsNumber: true,
      cycle: { select: { cycleNumber: true } },
      summary: { select: { status: true } },
    },
  });

  return rows.map((r) => ({
    inningsId: r.id,
    matchId: r.matchId,
    cycleNumber: r.cycle.cycleNumber,
    inningsNumber: r.inningsNumber,
    currentStatus: r.summary?.status ?? null,
  }));
}

export async function getSummaryDatabaseStats(client: DbClient = prisma) {
  const [totalCompletedInnings, rows] = await Promise.all([
    client.innings.count({ where: { status: 'COMPLETED' } }),
    client.inningsSummary.findMany({
      select: { status: true, source: true, highlights: true },
    }),
  ]);

  let completedAiSummaries = 0;
  let fallbackSummaries = 0;
  let pendingSummaries = 0;
  let processingSummaries = 0;
  let failedSummaries = 0;
  let compliantThreeHighlightCount = 0;
  let completedOrFallbackTotal = 0;

  for (const row of rows) {
    if (row.status === 'COMPLETED' && row.source === 'AI') {
      completedAiSummaries += 1;
    } else if (row.status === 'FALLBACK' || row.source === 'TEMPLATE') {
      fallbackSummaries += 1;
    } else if (row.status === 'PENDING') {
      pendingSummaries += 1;
    } else if (row.status === 'PROCESSING') {
      processingSummaries += 1;
    } else if (row.status === 'FAILED') {
      failedSummaries += 1;
    }

    if (row.status === 'COMPLETED' || row.status === 'FALLBACK') {
      completedOrFallbackTotal += 1;
      if (
        Array.isArray(row.highlights) &&
        row.highlights.length === 3 &&
        row.highlights.every((h) => typeof h === 'string' && h.trim().length > 0)
      ) {
        compliantThreeHighlightCount += 1;
      }
    }
  }

  return {
    totalCompletedInnings,
    totalSummaryRecords: rows.length,
    completedAiSummaries,
    fallbackSummaries,
    pendingSummaries,
    processingSummaries,
    failedSummaries,
    aiCoverageRatio:
      totalCompletedInnings > 0
        ? Number(((completedAiSummaries / totalCompletedInnings) * 100).toFixed(1))
        : 0,
    threeHighlightComplianceRate:
      completedOrFallbackTotal > 0
        ? Number(((compliantThreeHighlightCount / completedOrFallbackTotal) * 100).toFixed(1))
        : 100,
  };
}
