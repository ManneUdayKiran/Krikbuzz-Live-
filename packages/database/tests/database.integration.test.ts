import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { seedDatabase } from '../prisma/seed.js';
import { allocateNextSequence, countBallsForMatch } from '../src/repositories/ball.repository.js';
import { findCurrentMatchState, findOverByNumber } from '../src/repositories/match.repository.js';
import { createTestDbClient, resetTestDatabase, verifyTestDbReady } from './helpers/testDb.js';

describe('PostgreSQL Sequence Allocation & Repository Integration Tests (25–28)', () => {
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

  it('25. concurrent sequence allocation produces unique contiguous committed values', async () => {
    const allocated = await Promise.all(
      Array.from({ length: 10 }, () =>
        prisma.$transaction(async (tx) => allocateNextSequence('demo', tx)),
      ),
    );

    const sorted = [...allocated].sort((a, b) => Number(a - b));
    expect(sorted).toEqual([1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n, 9n, 10n]);

    const match = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(match.currentSeq).toBe(10n);
  });

  it('26. transaction rollback restores currentSeq without leaving gaps', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await allocateNextSequence('demo', tx);
        throw new Error('Simulated delivery persistence failure');
      }),
    ).rejects.toThrow('Simulated delivery persistence failure');

    const matchAfterRollback = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(matchAfterRollback.currentSeq).toBe(0n);

    const nextSeq = await prisma.$transaction(async (tx) => allocateNextSequence('demo', tx));
    expect(nextSeq).toBe(1n);
  });

  it('27 & 28. new innings and new match cycle preserve monotonic match sequence numbers', async () => {
    const seq1 = await prisma.$transaction(async (tx) => allocateNextSequence('demo', tx));
    expect(seq1).toBe(1n);

    const state = await findCurrentMatchState('demo', prisma);
    expect(state?.currentCycle?.cycleNumber).toBe(1);
    expect(state?.currentInnings?.inningsNumber).toBe(1);
    expect(state?.currentOver?.overNumber).toBe(1);

    const over1In2 = await findOverByNumber(
      (
        await prisma.innings.findUniqueOrThrow({
          where: {
            cycleId_inningsNumber: {
              cycleId: state!.currentCycle!.id,
              inningsNumber: 2,
            },
          },
        })
      ).id,
      1,
      prisma,
    );
    expect(over1In2?.overNumber).toBe(1);

    // Transition to innings 2 and allocate seq 2
    await prisma.innings.update({
      where: { id: state!.currentInnings!.id },
      data: { status: 'COMPLETED' },
    });
    await prisma.innings.update({
      where: {
        cycleId_inningsNumber: {
          cycleId: state!.currentCycle!.id,
          inningsNumber: 2,
        },
      },
      data: { status: 'LIVE', target: 150 },
    });

    const seq2 = await prisma.$transaction(async (tx) => allocateNextSequence('demo', tx));
    expect(seq2).toBe(2n);

    // Complete cycle 1 and create cycle 2, verifying sequence continues to 3n
    await prisma.matchCycle.update({
      where: { id: state!.currentCycle!.id },
      data: { status: 'COMPLETED', startSeq: 1n, endSeq: 2n },
    });
    const cycle2 = await prisma.matchCycle.create({
      data: {
        matchId: 'demo',
        cycleNumber: 2,
        status: 'LIVE',
        currentInningsNumber: 1,
        firstBattingTeamId: state!.match.teamAId,
      },
    });
    await prisma.match.update({
      where: { id: 'demo' },
      data: { currentCycleId: cycle2.id },
    });

    const seq3 = await prisma.$transaction(async (tx) => allocateNextSequence('demo', tx));
    expect(seq3).toBe(3n);
    expect(await countBallsForMatch('demo', prisma)).toBe(0);
  });
});
