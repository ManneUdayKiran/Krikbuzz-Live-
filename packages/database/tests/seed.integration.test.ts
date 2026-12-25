import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { seedDatabase } from '../prisma/seed.js';
import { createTestDbClient, resetTestDatabase, verifyTestDbReady } from './helpers/testDb.js';

describe('PostgreSQL Seed & Idempotency Integration Tests (39–46)', () => {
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

  it('39–44. creates expected fresh seed record counts across all match tables', async () => {
    expect(await prisma.team.count()).toBe(2);
    expect(await prisma.player.count()).toBe(22);
    expect(await prisma.match.count()).toBe(1);
    expect(await prisma.matchCycle.count()).toBe(1);
    expect(await prisma.matchPlayer.count()).toBe(22);
    expect(await prisma.innings.count()).toBe(2);
    expect(await prisma.over.count()).toBe(40);
    expect(await prisma.ball.count()).toBe(0);
    expect(await prisma.prediction.count()).toBe(0);
    expect(await prisma.chatMessage.count()).toBe(0);

    const demo = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(demo.title).toBe('India vs Australia');
    expect(demo.currentSeq).toBe(0n);
  });

  it('45. repeated seed does not duplicate records', async () => {
    await seedDatabase(prisma);
    await seedDatabase(prisma);

    expect(await prisma.team.count()).toBe(2);
    expect(await prisma.player.count()).toBe(22);
    expect(await prisma.match.count()).toBe(1);
    expect(await prisma.matchCycle.count()).toBe(1);
    expect(await prisma.matchPlayer.count()).toBe(22);
    expect(await prisma.innings.count()).toBe(2);
    expect(await prisma.over.count()).toBe(40);
  });

  it('46. repeated seed does not overwrite progressed match state', async () => {
    const cycle1 = await prisma.matchCycle.findFirstOrThrow({ where: { matchId: 'demo' } });
    const innings1 = await prisma.innings.findUniqueOrThrow({
      where: { cycleId_inningsNumber: { cycleId: cycle1.id, inningsNumber: 1 } },
    });
    const over1 = await prisma.over.findUniqueOrThrow({
      where: { inningsId_overNumber: { inningsId: innings1.id, overNumber: 1 } },
    });

    await prisma.match.update({
      where: { id: 'demo' },
      data: { currentSeq: 42n },
    });
    await prisma.innings.update({
      where: { id: innings1.id },
      data: { totalRuns: 67, wickets: 2, legalBalls: 36, totalDeliveries: 38 },
    });
    await prisma.over.update({
      where: { id: over1.id },
      data: { status: 'COMPLETED', totalRuns: 12, legalBalls: 6, totalDeliveries: 6 },
    });

    await seedDatabase(prisma);

    const matchAfter = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    const inningsAfter = await prisma.innings.findUniqueOrThrow({ where: { id: innings1.id } });
    const overAfter = await prisma.over.findUniqueOrThrow({ where: { id: over1.id } });

    expect(matchAfter.currentSeq).toBe(42n);
    expect(inningsAfter.totalRuns).toBe(67);
    expect(inningsAfter.wickets).toBe(2);
    expect(inningsAfter.legalBalls).toBe(36);
    expect(overAfter.status).toBe('COMPLETED');
    expect(overAfter.totalRuns).toBe(12);
  });
});
