import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  executeTransactionalDelivery,
  getAvailablePredictionForMatch,
  getLeaderboardPaginated,
  getUserPredictionHistory,
  getUserPredictionStats,
  scoreCompletedOverPredictionsTransactional,
  submitOverPredictionTransactional,
  voidIncompleteAndUnstartedOversTransactional,
  type PrismaClient,
} from '../src/index.js';
import { seedDatabase } from '../prisma/seed.js';
import { createTestDbClient, resetTestDatabase } from './helpers/testDb.js';

describe('PostgreSQL Predictions Integration & Concurrency Tests (Sections 42 & 43)', () => {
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

  async function createFanUsers(count: number) {
    const users = [];
    for (let i = 0; i < count; i += 1) {
      const user = await db.user.create({
        data: {
          name: `Test Fan ${i + 1}`,
          email: `testfan_${i + 1}@example.com`,
          passwordHash: 'argon2-test-hash-not-used',
          role: 'FAN',
        },
      });
      users.push(user);
    }
    return users;
  }

  it('Test A: 50 concurrent duplicate submissions from one user yield 1 accepted and 49 duplicates', async () => {
    const [fan] = await createFanUsers(1);
    const available = await getAvailablePredictionForMatch('demo', db);
    expect(available.isOpen).toBe(true);
    expect(available.availableOver).toBe(1);

    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () =>
        submitOverPredictionTransactional({
          userId: fan!.id,
          matchId: 'demo',
          inningsNumber: available.innings!,
          overNumber: available.availableOver!,
          bucket: '6-10',
          client: db,
        }),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(49);

    const dbCount = await db.prediction.count({ where: { userId: fan!.id } });
    expect(dbCount).toBe(1);
  });

  it('Test B & D & E: 50 users predict concurrently and concurrent scoring workers award exact idempotent points', async () => {
    const fans = await createFanUsers(50);

    const results = await Promise.all(
      fans.map((fan, idx) =>
        submitOverPredictionTransactional({
          userId: fan.id,
          matchId: 'demo',
          inningsNumber: 1,
          overNumber: 1,
          bucket: idx % 3 === 0 ? '0-5' : idx % 3 === 1 ? '6-10' : '11+',
          client: db,
        }),
      ),
    );
    expect(results).toHaveLength(50);

    // Complete Over 1 deterministically with 6 singles (= 6 runs -> bucket '6-10')
    for (let i = 0; i < 6; i += 1) {
      await executeTransactionalDelivery({
        matchId: 'demo',
        mode: 'manual',
        client: db,
        explicitOutcome: {
          extraType: 'NONE',
          runsOffBat: 1,
          wideRuns: 0,
          noBallRuns: 0,
          byeRuns: 0,
          legByeRuns: 0,
          completedRunningRuns: 1,
          isLegal: true,
          isWicket: false,
          wicketType: null,
          dismissedEnd: null,
          fielderId: null,
          creditedToBowler: true,
          boundaryType: null,
          shotType: 'DRIVE',
          shotDirection: 'OFF',
        },
      });
    }

    const over1 = await db.over.findFirstOrThrow({
      where: { matchId: 'demo', overNumber: 1, innings: { inningsNumber: 1 } },
    });
    expect(over1.status).toBe('COMPLETED');
    expect(over1.totalRuns).toBe(6);

    // Concurrent scoring workers run simultaneously on the same completed over
    const scoreRuns = await Promise.all([
      scoreCompletedOverPredictionsTransactional({ overId: over1.id, client: db }),
      scoreCompletedOverPredictionsTransactional({ overId: over1.id, client: db }),
      scoreCompletedOverPredictionsTransactional({ overId: over1.id, client: db }),
    ]);

    const freshlyScored = scoreRuns.filter((r) => !r.alreadyScored);
    expect(freshlyScored).toHaveLength(1);
    expect(freshlyScored[0]!.scoredCount).toBe(50);

    // Verify public leaderboard excludes emails, orders deterministically, and paginates with global ranks
    const page1 = await getLeaderboardPaginated({
      matchId: 'demo',
      scope: 'current',
      page: 1,
      limit: 10,
      client: db,
    });
    const page2 = await getLeaderboardPaginated({
      matchId: 'demo',
      scope: 'current',
      page: 2,
      limit: 10,
      client: db,
    });

    expect(page1.totalUsers).toBe(50);
    expect(page1.entries).toHaveLength(10);
    expect(page1.entries[0]!.rank).toBe(1);
    expect(page2.entries[0]!.rank).toBe(11);
    expect('email' in page1.entries[0]!).toBe(false);

    const history = await getUserPredictionHistory({
      matchId: 'demo',
      userId: fans[1]!.id, // predicted '6-10' -> 10 pts
      client: db,
    });
    expect(history.predictions[0]!.points).toBe(10);

    const stats = await getUserPredictionStats({
      matchId: 'demo',
      userId: fans[1]!.id,
      client: db,
    });
    expect(stats.totalPoints).toBe(10);
    expect(stats.accuracy).toBe(100);
  });

  it('Test C: enforces serialization barrier between prediction submission and first delivery of an over', async () => {
    const [fan1, fan2] = await createFanUsers(2);

    // Order 1: simulator commits first ball of Over 1 -> prediction must be rejected with PREDICTION_LOCKED
    await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      client: db,
    });

    await expect(
      submitOverPredictionTransactional({
        userId: fan1!.id,
        matchId: 'demo',
        inningsNumber: 1,
        overNumber: 1,
        bucket: '0-5',
        client: db,
      }),
    ).rejects.toMatchObject({ code: 'PREDICTION_LOCKED' });

    // Order 2: fan2 submits Over 2 before first delivery of Over 2 -> accepted and becomes LOCKED once Over 2 starts
    await submitOverPredictionTransactional({
      userId: fan2!.id,
      matchId: 'demo',
      inningsNumber: 1,
      overNumber: 2,
      bucket: '6-10',
      client: db,
    });

    // Finish Over 1 (5 more legal balls) + bowl 1 delivery of Over 2
    for (let i = 0; i < 6; i += 1) {
      await executeTransactionalDelivery({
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
          shotType: 'DEFENCE',
          shotDirection: 'OFF',
        },
      });
    }

    const lockedPred = await db.prediction.findFirstOrThrow({
      where: { userId: fan2!.id },
    });
    expect(lockedPred.status).toBe('LOCKED');
    expect(lockedPred.lockedAt).not.toBeNull();
  });

  it('Test F: voids abandoned/unstarted overs while preserving completed overs for scoring', async () => {
    const [fan] = await createFanUsers(1);
    const over2 = await db.over.findFirstOrThrow({
      where: { matchId: 'demo', overNumber: 2, innings: { inningsNumber: 1 } },
    });

    await db.over.update({
      where: { id: over2.id },
      data: { status: 'ABANDONED' },
    });
    await db.prediction.create({
      data: {
        userId: fan!.id,
        overId: over2.id,
        bucket: 'SIX_TO_TEN',
        status: 'SUBMITTED',
      },
    });

    const voidRes = await voidIncompleteAndUnstartedOversTransactional({
      inningsId: over2.inningsId,
      overId: over2.id,
      reason: 'INNINGS_ENDED_EARLY',
      client: db,
    });
    expect(voidRes.voidedCount).toBe(1);

    const updated = await db.prediction.findFirstOrThrow({ where: { userId: fan!.id } });
    expect(updated.status).toBe('VOID');
    expect(updated.points).toBeNull();
    expect(updated.voidReason).toBe('INNINGS_ENDED_EARLY');
  });
});
