import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  acquireBallCommentaryClaim,
  executeTransactionalDelivery,
  findCommentariesInRange,
  findDeliveriesNeedingCommentaryRecovery,
  getCommentaryCoverageStats,
  loadAuthoritativeBallForCommentary,
  persistAiCommentaryTransactional,
  persistFallbackCommentaryTransactional,
  type PrismaClient,
} from '../src/index.js';
import { seedDatabase } from '../prisma/seed.js';
import { createTestDbClient, resetTestDatabase } from './helpers/testDb.js';

describe('PostgreSQL Commentary Pipeline, Locking, Versioning & Recovery Tests (Section 36)', () => {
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

  it('creates COMMENTARY_REQUESTED atomically on delivery, isolates Match.currentSeq, enforces single active claim, allows fallback->AI upgrade, and blocks AI->fallback overwrite', async () => {
    const delivery = await executeTransactionalDelivery({
      matchId: 'demo',
      mode: 'manual',
      client: db,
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
        dismissedEnd: null,
        fielderId: null,
        creditedToBowler: true,
        boundaryType: 'SIX',
        shotType: 'Lofted drive',
        shotDirection: 'Long-on',
      },
    });
    if (delivery.status !== 'committed') {
      throw new Error(`Expected committed delivery, got ${delivery.status}`);
    }

    const outboxReq = await db.outboxEvent.findFirst({
      where: { matchId: 'demo', eventType: 'COMMENTARY_REQUESTED', seq: delivery.seq },
    });
    expect(outboxReq).not.toBeNull();
    const ballId = outboxReq!.aggregateId;

    const matchBefore = await db.match.findUniqueOrThrow({ where: { id: 'demo' } });

    // Two concurrent claim attempts: strictly one wins
    const [claimA, claimB] = await Promise.all([
      acquireBallCommentaryClaim({ ballId, claimToken: 'worker-a', leaseMs: 10_000, client: db }),
      acquireBallCommentaryClaim({ ballId, claimToken: 'worker-b', leaseMs: 10_000, client: db }),
    ]);
    expect([claimA, claimB].filter(Boolean)).toHaveLength(1);

    const winnerToken = claimA ? 'worker-a' : 'worker-b';
    const ballFacts = await loadAuthoritativeBallForCommentary(ballId, db);
    expect(ballFacts?.seq).toBe(Number(delivery.seq));

    // Persist TEMPLATE fallback as v1
    const fb = await persistFallbackCommentaryTransactional({
      ballId,
      claimToken: winnerToken,
      commentary: 'SIX! Rohit Sharma clears long-on off Mitchell Starc.',
      errorCode: 'PROVIDER_TIMEOUT',
      nextRetryAt: new Date(Date.now() - 1000),
      cycle: 1,
      innings: 1,
      client: db,
    });
    expect(fb.persisted).toBe(true);
    expect(fb.version).toBe(1);

    // Recovery query discovers eligible FALLBACK row cleanly
    const recoverable = await findDeliveriesNeedingCommentaryRecovery({
      matchId: 'demo',
      limit: 10,
      includeFallback: true,
      matureAgeMs: 0,
      client: db,
    });
    expect(recoverable.some((r) => r.id === ballId)).toBe(true);

    // Reclaim for AI upgrade & commit COMPLETED AI v2
    const reclaimed = await acquireBallCommentaryClaim({
      ballId,
      claimToken: 'worker-ai',
      leaseMs: 10_000,
      allowFallbackUpgrade: true,
      client: db,
    });
    expect(reclaimed).toBe(true);

    const aiSave = await persistAiCommentaryTransactional({
      ballId,
      claimToken: 'worker-ai',
      commentary: 'SIX! Rohit Sharma launches Mitchell Starc over long-on.',
      model: 'llama-3.1-8b-instant',
      inputTokens: 48,
      outputTokens: 13,
      latencyMs: 120,
      cycle: 1,
      innings: 1,
      client: db,
    });
    expect(aiSave.persisted).toBe(true);
    expect(aiSave.version).toBe(2);

    // Stale fallback cannot overwrite COMPLETED AI commentary
    const staleOverwrite = await persistFallbackCommentaryTransactional({
      ballId,
      claimToken: 'stale-worker',
      commentary: 'STALE FALLBACK',
      errorCode: 'TIMEOUT',
      nextRetryAt: null,
      cycle: 1,
      innings: 1,
      client: db,
    });
    expect(staleOverwrite.persisted).toBe(false);

    // Match.currentSeq and ball score must never change
    const matchAfter = await db.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(matchAfter.currentSeq).toBe(matchBefore.currentSeq);

    const range = await findCommentariesInRange({
      matchId: 'demo',
      fromSeq: 1,
      toSeq: 10,
      client: db,
    });
    expect(range.items).toHaveLength(1);
    expect(range.items[0]?.source).toBe('ai');
    expect(range.items[0]?.version).toBe(2);

    const coverage = await getCommentaryCoverageStats({ matchId: 'demo', client: db });
    expect(coverage.stats.aiCompletedCount).toBe(1);
    expect(coverage.stats.aiCoveragePct).toBe(100);
  });
});
