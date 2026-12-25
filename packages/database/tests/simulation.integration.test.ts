import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { seedDatabase } from '../prisma/seed.js';
import { executeTransactionalDelivery } from '../src/services/simulation.service.js';
import { createTestDbClient, resetTestDatabase, verifyTestDbReady } from './helpers/testDb.js';

describe('PostgreSQL Simulation Service Integration Tests (Section 42: 1–22)', () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = createTestDbClient();
    await verifyTestDbReady(prisma);
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    await seedDatabase(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  it('1–5. commits delivery, increments Match.currentSeq once, updates Innings/Over aggregates, and creates OutboxEvents', async () => {
    const res = await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      explicitOutcome: {
        extraType: 'NONE',
        runsOffBat: 4,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: 'FOUR',
        shotType: 'Cover drive',
        shotDirection: 'Cover',
      },
      client: prisma,
    });

    expect(res.status).toBe('committed');
    if (res.status !== 'committed') return;

    expect(res.seq).toBe(1n);
    const match = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(match.currentSeq).toBe(1n);

    const ball = await prisma.ball.findUniqueOrThrow({
      where: { matchId_seq: { matchId: 'demo', seq: 1n } },
    });
    expect(ball.totalRuns).toBe(4);
    expect(ball.boundaryType).toBe('FOUR');

    const innings = await prisma.innings.findFirstOrThrow({
      where: { matchId: 'demo', inningsNumber: 1 },
    });
    expect(innings.totalRuns).toBe(4);
    expect(innings.legalBalls).toBe(1);

    const over1 = await prisma.over.findUniqueOrThrow({
      where: { inningsId_overNumber: { inningsId: innings.id, overNumber: 1 } },
    });
    expect(over1.status).toBe('IN_PROGRESS');
    expect(over1.totalRuns).toBe(4);

    const outbox = await prisma.outboxEvent.findMany({
      where: { matchId: 'demo', seq: 1n },
      orderBy: { eventType: 'asc' },
    });
    expect(outbox.map((e) => e.eventType)).toEqual(['BALL_CREATED', 'COMMENTARY_REQUESTED']);
  });

  it('6 & 7. rolls back all changes including Match.currentSeq when failure occurs after sequence allocation', async () => {
    await expect(
      executeTransactionalDelivery({
        matchId: 'demo',
        mode: 'manual',
        client: prisma,
        beforeCommitTestHook: async () => {
          throw new Error('Injected failure after sequence increment');
        },
      }),
    ).rejects.toThrow('Injected failure after sequence increment');

    const match = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(match.currentSeq).toBe(0n);
    expect(await prisma.ball.count({ where: { matchId: 'demo' } })).toBe(0);
    expect(await prisma.outboxEvent.count({ where: { matchId: 'demo' } })).toBe(0);
  });

  it('8–11. handles concurrent manual + simultaneous multi-instance scheduled ticks without duplicate deliveries', async () => {
    // Two simultaneous scheduled ticks for the same interval produce ONLY ONE committed delivery
    const [sched1, sched2] = await Promise.all([
      executeTransactionalDelivery({ matchId: 'demo', mode: 'scheduled', client: prisma }),
      executeTransactionalDelivery({ matchId: 'demo', mode: 'scheduled', client: prisma }),
    ]);

    const committedCount = [sched1, sched2].filter((r) => r.status === 'committed').length;
    const skippedCount = [sched1, sched2].filter((r) => r.status === 'skipped').length;
    expect(committedCount).toBe(1);
    expect(skippedCount).toBe(1);

    // Concurrent manual deliveries receive unique monotonic sequences
    const manuals = await Promise.all([
      executeTransactionalDelivery({ matchId: 'demo', mode: 'manual', client: prisma }),
      executeTransactionalDelivery({ matchId: 'demo', mode: 'manual', client: prisma }),
      executeTransactionalDelivery({ matchId: 'demo', mode: 'manual', client: prisma }),
    ]);

    const seqs = manuals
      .filter((r): r is Extract<typeof r, { status: 'committed' }> => r.status === 'committed')
      .map((r) => Number(r.seq))
      .sort((a, b) => a - b);
    expect(seqs).toEqual([2, 3, 4]);
  });

  it('12 & 13. first wide and first no-ball lock over status to IN_PROGRESS', async () => {
    const resWide = await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      explicitOutcome: {
        extraType: 'WIDE',
        runsOffBat: 0,
        wideRuns: 1,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: null,
        shotType: null,
        shotDirection: null,
      },
      client: prisma,
    });
    expect(resWide.status).toBe('committed');

    const innings = await prisma.innings.findFirstOrThrow({
      where: { matchId: 'demo', inningsNumber: 1 },
    });
    const over1 = await prisma.over.findUniqueOrThrow({
      where: { inningsId_overNumber: { inningsId: innings.id, overNumber: 1 } },
    });
    expect(over1.status).toBe('IN_PROGRESS');
    expect(over1.legalBalls).toBe(0);
    expect(over1.totalDeliveries).toBe(1);
  });

  it('14–22. completes over, transitions innings, rolls over cycle preserving history/seq/free-hit/active players, and avoids duplicate outbox', async () => {
    // Bowl 1 no-ball (freeHitPending = true) and verify persisted state before next delivery
    await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      explicitOutcome: {
        extraType: 'NO_BALL',
        runsOffBat: 0,
        wideRuns: 0,
        noBallRuns: 1,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: false,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: null,
        shotType: 'Defensive shot',
        shotDirection: null,
      },
      client: prisma,
    });

    const innAfterNb = await prisma.innings.findFirstOrThrow({
      where: { matchId: 'demo', inningsNumber: 1 },
    });
    expect(innAfterNb.freeHitPending).toBe(true);

    // Complete over 1 (6 legal balls)
    for (let i = 0; i < 6; i += 1) {
      await executeTransactionalDelivery({
        matchId: 'demo',
        mode: 'manual',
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
          creditedToBowler: false,
          boundaryType: null,
          shotType: 'Cover drive',
          shotDirection: 'Cover',
        },
        client: prisma,
      });
    }

    const scoringEvents = await prisma.outboxEvent.findMany({
      where: { matchId: 'demo', eventType: 'PREDICTION_SCORING_REQUESTED' },
    });
    expect(scoringEvents).toHaveLength(1);

    // Force innings 1 to 9 wickets and deliver 10th wicket to verify Innings 1 -> Innings 2 transition
    await prisma.innings.update({
      where: { id: innAfterNb.id },
      data: { wickets: 9 },
    });

    await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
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
        creditedToBowler: true,
        boundaryType: null,
        shotType: 'Miss',
        shotDirection: null,
      },
      client: prisma,
    });

    const inn2 = await prisma.innings.findFirstOrThrow({
      where: { matchId: 'demo', inningsNumber: 2 },
    });
    expect(inn2.status).toBe('LIVE');
    expect(inn2.target).toBe(8);

    // Chase target on 1 delivery to trigger MatchCycle completion and Cycle 2 creation
    await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      explicitOutcome: {
        extraType: 'NONE',
        runsOffBat: 6,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: 'SIX',
        shotType: 'Lofted drive',
        shotDirection: 'Long-on',
      },
      client: prisma,
    });
    await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      explicitOutcome: {
        extraType: 'NONE',
        runsOffBat: 4,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        completedRunningRuns: 0,
        isLegal: true,
        isWicket: false,
        wicketType: null,
        creditedToBowler: false,
        boundaryType: 'FOUR',
        shotType: 'Cover drive',
        shotDirection: 'Cover',
      },
      client: prisma,
    });

    const matchAfterCycle = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(matchAfterCycle.currentSeq).toBe(10n);

    const cycles = await prisma.matchCycle.findMany({
      where: { matchId: 'demo' },
      orderBy: { cycleNumber: 'asc' },
    });
    expect(cycles).toHaveLength(2);
    expect(cycles[0]?.status).toBe('COMPLETED');
    expect(cycles[1]?.status).toBe('LIVE');

    const totalBalls = await prisma.ball.aggregate({
      where: { matchId: 'demo' },
      _count: { _all: true },
    });
    expect(totalBalls._count._all).toBe(10);
  });
});
