import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  claimNotificationDeliverySlot,
  deleteUserPushSubscription,
  executeTransactionalDelivery,
  findEligiblePushSubscriptionsBatch,
  getPushDatabaseStats,
  loadAuthoritativeWicketBall,
  markNotificationDeliveryFailure,
  markNotificationDeliverySent,
  upsertPushSubscriptionForUser,
  type PrismaClient,
} from '../src/index.js';
import { seedDatabase } from '../prisma/seed.js';
import { createTestDbClient, resetTestDatabase } from './helpers/testDb.js';

describe('PostgreSQL Web Push Subscription, Atomic Wicket Outbox & Delivery Idempotency Integration Tests (Section 34)', () => {
  let db!: PrismaClient;

  beforeAll(async () => {
    const client = createTestDbClient();
    await client.$connect();
    db = client;
  });

  beforeEach(async () => {
    if (!db) {
      throw new Error('Test database client not initialized.');
    }
    await resetTestDatabase(db);
    await seedDatabase(db);
  });

  afterAll(async () => {
    if (db) {
      await db.$disconnect();
    }
  });

  it('persists subscriptions without duplicating endpoints, enforces user ownership, emits atomic WICKET_NOTIFICATION_REQUESTED, and deduplicates NotificationDelivery', async () => {
    const user1 = await db.user.create({
      data: {
        name: 'Fan One',
        email: 'fan1@example.com',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$salt$hash',
        role: 'FAN',
      },
    });
    const user2 = await db.user.create({
      data: {
        name: 'Fan Two',
        email: 'fan2@example.com',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$salt$hash',
        role: 'FAN',
      },
    });

    const p256dh = Buffer.alloc(65, 5).toString('base64url');
    const auth = Buffer.alloc(16, 9).toString('base64url');

    // Register two devices for user1 and one for user2
    const dev1 = await upsertPushSubscriptionForUser(
      {
        userId: user1.id,
        endpoint: 'https://fcm.googleapis.com/fcm/send/dev-1',
        p256dh,
        auth,
        matchId: 'demo',
      },
      db,
    );
    expect(dev1.created).toBe(true);

    // Re-registering same endpoint updates without creating a duplicate row
    const dev1Dup = await upsertPushSubscriptionForUser(
      {
        userId: user1.id,
        endpoint: 'https://fcm.googleapis.com/fcm/send/dev-1',
        p256dh,
        auth,
        matchId: 'demo',
      },
      db,
    );
    expect(dev1Dup.created).toBe(false);
    expect(dev1Dup.subscription.id).toBe(dev1.subscription.id);

    await upsertPushSubscriptionForUser(
      {
        userId: user1.id,
        endpoint: 'https://fcm.googleapis.com/fcm/send/dev-2',
        p256dh,
        auth,
        matchId: 'demo',
      },
      db,
    );
    await upsertPushSubscriptionForUser(
      {
        userId: user2.id,
        endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/user2-dev',
        p256dh,
        auth,
        matchId: 'demo',
      },
      db,
    );

    // User2 cannot delete User1 subscription
    const wrongDelete = await deleteUserPushSubscription(dev1.subscription.id, user2.id, db);
    expect(wrongDelete).toBe(false);

    // Non-wicket ball emits zero WICKET_NOTIFICATION_REQUESTED rows
    const dotBall = await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      client: db,
      explicitOutcome: {
        extraType: 'NONE',
        runsOffBat: 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedEnd: null,
        fielderId: null,
        creditedToBowler: true,
        boundaryType: null,
        shotType: 'Defense',
        shotDirection: 'Mid-off',
      },
    });
    expect(dotBall.status).toBe('committed');
    const nonWicketNotifs = await db.outboxEvent.count({
      where: { eventType: 'WICKET_NOTIFICATION_REQUESTED' },
    });
    expect(nonWicketNotifs).toBe(0);

    // Wicket delivery atomically inserts WICKET_NOTIFICATION_REQUESTED
    const wicketBall = await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      client: db,
      explicitOutcome: {
        extraType: 'NONE',
        runsOffBat: 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: true,
        isWicket: true,
        wicketType: 'BOWLED',
        dismissedEnd: 'striker',
        fielderId: null,
        creditedToBowler: true,
        boundaryType: null,
        shotType: 'Defensive miss',
        shotDirection: 'Stumps',
      },
    });
    if (wicketBall.status !== 'committed') {
      throw new Error('Expected committed wicket delivery');
    }

    const wicketOutbox = await db.outboxEvent.findFirst({
      where: { eventType: 'WICKET_NOTIFICATION_REQUESTED', seq: wicketBall.seq },
    });
    expect(wicketOutbox).not.toBeNull();
    expect(wicketOutbox!.idempotencyKey).toBe(`wicket:${wicketOutbox!.aggregateId}:notification`);

    const loadedWicket = await loadAuthoritativeWicketBall(wicketOutbox!.aggregateId, db);
    expect(loadedWicket?.isWicket).toBe(true);
    expect(loadedWicket?.wickets).toBe(1);

    const eligible = await findEligiblePushSubscriptionsBatch({ matchId: 'demo', limit: 20 }, db);
    expect(eligible).toHaveLength(3);

    // Durable delivery slot idempotency
    const slot1 = await claimNotificationDeliverySlot(
      { subscriptionId: dev1.subscription.id, matchId: 'demo', ballId: loadedWicket!.ballId },
      db,
    );
    expect(slot1.claimed).toBe(true);

    await markNotificationDeliverySent(
      {
        subscriptionId: dev1.subscription.id,
        ballId: loadedWicket!.ballId,
        providerStatusCode: 201,
      },
      db,
    );

    const dupSlot = await claimNotificationDeliverySlot(
      { subscriptionId: dev1.subscription.id, matchId: 'demo', ballId: loadedWicket!.ballId },
      db,
    );
    expect(dupSlot.claimed).toBe(false);
    expect(dupSlot.alreadyFinalized).toBe(true);

    // 410 expiry disables subscription
    await markNotificationDeliveryFailure(
      {
        subscriptionId: eligible[1]!.id,
        ballId: loadedWicket!.ballId,
        providerStatusCode: 410,
        errorCode: 'SUBSCRIPTION_GONE_410',
        isExpired: true,
      },
      db,
    );

    const stats = await getPushDatabaseStats(db);
    expect(stats.activeSubscriptions).toBe(2);
    expect(stats.expiredSubscriptions).toBe(1);
    expect(stats.sentDeliveries).toBe(1);
  });
});
