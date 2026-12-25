import { formatOvers } from '@krikbuzz/cricket-engine';
import { prisma } from '../client.js';
import { toSafeSeqNumber } from '../utils/serialization.js';
import { runInTransaction, type DbClient } from '../utils/transaction.js';

export interface PushSubscriptionEntity {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  enabled: boolean;
  matchId: string | null;
  currentMatchOnly: boolean;
  selectedTeamId: string | null;
  deviceLabel: string | null;
  expirationTime: number | null;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  lastErrorCode: string | null;
  failureCount: number;
  createdAt: Date;
  updatedAt: Date;
  lastUsedAt: Date | null;
}

export interface AuthoritativeWicketRecord {
  ballId: string;
  matchId: string;
  cycleId: string;
  cycleNumber: number;
  inningsId: string;
  inningsNumber: 1 | 2;
  inningsCompleted: boolean;
  seq: number;
  isWicket: boolean;
  wicketType: string | null;
  creditedToBowler: boolean;
  battingTeamId: string;
  battingTeamName: string;
  battingTeamShortName: string;
  bowlingTeamId: string;
  bowlingTeamName: string;
  bowlingTeamShortName: string;
  dismissedPlayerId: string | null;
  dismissedPlayerName: string | null;
  dismissedPlayerRuns: number | null;
  dismissedPlayerBalls: number | null;
  bowlerName: string | null;
  fielderName: string | null;
  runs: number;
  wickets: number;
  overs: string;
  occurredAt: Date;
}

function mapSubscription(row: {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  enabled: boolean;
  matchId: string | null;
  currentMatchOnly: boolean;
  selectedTeamId: string | null;
  deviceLabel: string | null;
  expirationTime: bigint | null;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  lastErrorCode: string | null;
  failureCount: number;
  createdAt: Date;
  updatedAt: Date;
  lastUsedAt: Date | null;
}): PushSubscriptionEntity {
  return {
    ...row,
    expirationTime: row.expirationTime !== null ? Number(row.expirationTime) : null,
  };
}

export async function upsertPushSubscriptionForUser(
  params: {
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    expirationTime?: number | null;
    matchId?: string | null;
    currentMatchOnly?: boolean;
    selectedTeamId?: string | null;
    deviceLabel?: string | null;
  },
  client: DbClient = prisma,
): Promise<{ subscription: PushSubscriptionEntity; created: boolean }> {
  const existing = await client.pushSubscription.findUnique({
    where: { endpoint: params.endpoint },
    select: { id: true, userId: true },
  });

  const expBigInt =
    params.expirationTime !== null &&
    params.expirationTime !== undefined &&
    Number.isFinite(params.expirationTime)
      ? BigInt(Math.trunc(params.expirationTime))
      : null;

  if (!existing) {
    const createdRow = await client.pushSubscription.create({
      data: {
        userId: params.userId,
        endpoint: params.endpoint,
        p256dh: params.p256dh,
        auth: params.auth,
        enabled: true,
        matchId: params.matchId ?? null,
        currentMatchOnly: params.currentMatchOnly ?? true,
        selectedTeamId: params.selectedTeamId ?? null,
        deviceLabel: params.deviceLabel ?? null,
        expirationTime: expBigInt,
        failureCount: 0,
        lastErrorCode: null,
        lastUsedAt: new Date(),
      },
    });
    return { subscription: mapSubscription(createdRow), created: true };
  }

  // Safely reconcile shared browser endpoint to the currently authenticated account
  // without creating duplicate physical endpoint rows.
  const updatedRow = await client.pushSubscription.update({
    where: { id: existing.id },
    data: {
      userId: params.userId,
      p256dh: params.p256dh,
      auth: params.auth,
      enabled: true,
      matchId: params.matchId ?? null,
      currentMatchOnly: params.currentMatchOnly ?? true,
      selectedTeamId: params.selectedTeamId ?? null,
      deviceLabel: params.deviceLabel ?? null,
      expirationTime: expBigInt,
      failureCount: 0,
      lastErrorCode: null,
      lastUsedAt: new Date(),
    },
  });

  return { subscription: mapSubscription(updatedRow), created: false };
}

export async function listUserPushSubscriptions(
  userId: string,
  client: DbClient = prisma,
): Promise<PushSubscriptionEntity[]> {
  const rows = await client.pushSubscription.findMany({
    where: { userId },
    orderBy: [{ updatedAt: 'desc' }],
    take: 25,
  });
  return rows.map(mapSubscription);
}

export async function findUserPushSubscriptionById(
  id: string,
  userId: string,
  client: DbClient = prisma,
): Promise<PushSubscriptionEntity | null> {
  const row = await client.pushSubscription.findFirst({
    where: { id, userId },
  });
  return row ? mapSubscription(row) : null;
}

export async function deleteUserPushSubscription(
  id: string,
  userId: string,
  client: DbClient = prisma,
): Promise<boolean> {
  const res = await client.pushSubscription.deleteMany({
    where: { id, userId },
  });
  return res.count > 0;
}

export async function loadAuthoritativeWicketBall(
  ballId: string,
  client: DbClient = prisma,
): Promise<AuthoritativeWicketRecord | null> {
  const ball = await client.ball.findUnique({
    where: { id: ballId },
    include: {
      match: { select: { ballsPerOver: true } },
      innings: {
        include: {
          cycle: { select: { id: true, cycleNumber: true } },
          battingTeam: { select: { id: true, name: true, shortName: true } },
          bowlingTeam: { select: { id: true, name: true, shortName: true } },
        },
      },
      dismissedPlayer: { select: { id: true, name: true } },
      bowler: { select: { id: true, name: true } },
      fielder: { select: { id: true, name: true } },
    },
  });

  if (!ball || !ball.isWicket) {
    return null;
  }

  let dismissedPlayerRuns: number | null = null;
  let dismissedPlayerBalls: number | null = null;

  if (ball.dismissedPlayerId) {
    const [batAgg, legalFaced] = await Promise.all([
      client.ball.aggregate({
        where: {
          inningsId: ball.inningsId,
          strikerId: ball.dismissedPlayerId,
          seq: { lte: ball.seq },
        },
        _sum: { runsOffBat: true },
      }),
      client.ball.count({
        where: {
          inningsId: ball.inningsId,
          strikerId: ball.dismissedPlayerId,
          extraType: { not: 'WIDE' },
          seq: { lte: ball.seq },
        },
      }),
    ]);
    dismissedPlayerRuns = batAgg._sum.runsOffBat ?? 0;
    dismissedPlayerBalls = legalFaced;
  }

  return {
    ballId: ball.id,
    matchId: ball.matchId,
    cycleId: ball.innings.cycle.id,
    cycleNumber: ball.innings.cycle.cycleNumber,
    inningsId: ball.inningsId,
    inningsNumber: ball.innings.inningsNumber === 2 ? 2 : 1,
    inningsCompleted: ball.innings.status === 'COMPLETED',
    seq: toSafeSeqNumber(ball.seq),
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    creditedToBowler: ball.creditedToBowler,
    battingTeamId: ball.innings.battingTeam.id,
    battingTeamName: ball.innings.battingTeam.name,
    battingTeamShortName: ball.innings.battingTeam.shortName,
    bowlingTeamId: ball.innings.bowlingTeam.id,
    bowlingTeamName: ball.innings.bowlingTeam.name,
    bowlingTeamShortName: ball.innings.bowlingTeam.shortName,
    dismissedPlayerId: ball.dismissedPlayerId,
    dismissedPlayerName: ball.dismissedPlayer?.name ?? null,
    dismissedPlayerRuns,
    dismissedPlayerBalls,
    bowlerName: ball.bowler.name,
    fielderName: ball.fielder?.name ?? null,
    runs: ball.inningsRunsAfter,
    wickets: ball.inningsWicketsAfter,
    overs: formatOvers(ball.inningsLegalBallsAfter, ball.match.ballsPerOver),
    occurredAt: ball.occurredAt,
  };
}

export async function findEligiblePushSubscriptionsBatch(
  params: {
    matchId: string;
    battingTeamId?: string;
    bowlingTeamId?: string;
    afterId?: string;
    limit: number;
  },
  client: DbClient = prisma,
): Promise<PushSubscriptionEntity[]> {
  const limit = Math.max(1, Math.min(params.limit, 100));
  const teamFilters: string[] = [];
  if (params.battingTeamId) teamFilters.push(params.battingTeamId);
  if (params.bowlingTeamId) teamFilters.push(params.bowlingTeamId);

  const rows = await client.pushSubscription.findMany({
    where: {
      enabled: true,
      OR: [{ currentMatchOnly: false }, { matchId: params.matchId }, { matchId: null }],
      ...(teamFilters.length > 0
        ? {
            AND: [
              {
                OR: [{ selectedTeamId: null }, { selectedTeamId: { in: teamFilters } }],
              },
            ],
          }
        : {}),
      ...(params.afterId ? { id: { gt: params.afterId } } : {}),
    },
    orderBy: { id: 'asc' },
    take: limit,
  });

  return rows.map(mapSubscription);
}

/**
 * Atomically acquires or verifies durable per-(subscription, ball, eventType) delivery slot.
 * Returns `claimed: true` only when not already SENT or EXPIRED.
 */
export async function claimNotificationDeliverySlot(
  params: {
    subscriptionId: string;
    matchId: string;
    ballId: string;
    eventType?: string;
  },
  client: DbClient = prisma,
): Promise<{ claimed: boolean; alreadyFinalized: boolean }> {
  const eventType = params.eventType ?? 'WICKET_NOTIFICATION';

  await client.$executeRaw`
    INSERT INTO notification_deliveries (
      id, subscription_id, match_id, ball_id, event_type, status, attempts, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(), ${params.subscriptionId}::uuid, ${params.matchId}, ${params.ballId}::uuid, ${eventType}, 'PENDING', 0, NOW(), NOW()
    )
    ON CONFLICT (subscription_id, ball_id, event_type) DO NOTHING
  `;

  const updated = await client.$executeRaw`
    UPDATE notification_deliveries
    SET attempts = attempts + 1,
        updated_at = NOW()
    WHERE subscription_id = ${params.subscriptionId}::uuid
      AND ball_id = ${params.ballId}::uuid
      AND event_type = ${eventType}
      AND status IN ('PENDING', 'FAILED')
  `;

  if (Number(updated) > 0) {
    return { claimed: true, alreadyFinalized: false };
  }
  return { claimed: false, alreadyFinalized: true };
}

export async function markNotificationDeliverySent(
  params: {
    subscriptionId: string;
    ballId: string;
    providerStatusCode: number;
    eventType?: string;
  },
  client: DbClient = prisma,
): Promise<void> {
  const eventType = params.eventType ?? 'WICKET_NOTIFICATION';
  const now = new Date();
  await runInTransaction(async (tx) => {
    await tx.notificationDelivery.updateMany({
      where: {
        subscriptionId: params.subscriptionId,
        ballId: params.ballId,
        eventType,
      },
      data: {
        status: 'SENT',
        providerStatusCode: params.providerStatusCode,
        sentAt: now,
        lastErrorCode: null,
      },
    });
    await tx.pushSubscription.update({
      where: { id: params.subscriptionId },
      data: {
        lastSuccessAt: now,
        lastUsedAt: now,
        failureCount: 0,
        lastErrorCode: null,
      },
    });
  }, client);
}

export async function markNotificationDeliveryFailure(
  params: {
    subscriptionId: string;
    ballId: string;
    providerStatusCode?: number;
    errorCode: string;
    isExpired: boolean;
    eventType?: string;
  },
  client: DbClient = prisma,
): Promise<void> {
  const eventType = params.eventType ?? 'WICKET_NOTIFICATION';
  const now = new Date();

  await runInTransaction(async (tx) => {
    await tx.notificationDelivery.updateMany({
      where: {
        subscriptionId: params.subscriptionId,
        ballId: params.ballId,
        eventType,
      },
      data: {
        status: params.isExpired ? 'EXPIRED' : 'FAILED',
        ...(params.providerStatusCode !== undefined
          ? { providerStatusCode: params.providerStatusCode }
          : {}),
        lastErrorCode: params.errorCode.slice(0, 64),
      },
    });
    await tx.pushSubscription.update({
      where: { id: params.subscriptionId },
      data: {
        ...(params.isExpired ? { enabled: false } : {}),
        lastFailureAt: now,
        lastErrorCode: params.errorCode.slice(0, 64),
        failureCount: { increment: 1 },
      },
    });
  }, client);
}

export async function markPushSubscriptionExpired(
  subscriptionId: string,
  errorCode = 'SUBSCRIPTION_EXPIRED',
  client: DbClient = prisma,
): Promise<void> {
  await client.pushSubscription.updateMany({
    where: { id: subscriptionId },
    data: {
      enabled: false,
      lastFailureAt: new Date(),
      lastErrorCode: errorCode.slice(0, 64),
      failureCount: { increment: 1 },
    },
  });
}

export async function getPushDatabaseStats(client: DbClient = prisma): Promise<{
  totalSubscriptions: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  sentDeliveries: number;
  failedDeliveries: number;
}> {
  const [
    totalSubscriptions,
    activeSubscriptions,
    expiredSubscriptions,
    sentDeliveries,
    failedDeliveries,
  ] = await Promise.all([
    client.pushSubscription.count(),
    client.pushSubscription.count({ where: { enabled: true } }),
    client.pushSubscription.count({ where: { enabled: false } }),
    client.notificationDelivery.count({ where: { status: 'SENT' } }),
    client.notificationDelivery.count({ where: { status: 'FAILED' } }),
  ]);

  return {
    totalSubscriptions,
    activeSubscriptions,
    expiredSubscriptions,
    sentDeliveries,
    failedDeliveries,
  };
}
