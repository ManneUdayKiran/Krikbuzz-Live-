import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  acquireInningsSummaryClaim,
  findCompletedInningsNeedingSummaryRecovery,
  findMatchSummariesHistory,
  findMatchSummaryRecord,
  getSummaryDatabaseStats,
  loadCompletedInningsForSummary,
  persistAiInningsSummaryTransactional,
  persistFallbackInningsSummaryTransactional,
  resolveBoundedDatabaseUrl,
  type PrismaClient,
} from '../src/index.js';
import { seedDatabase } from '../prisma/seed.js';
import { createTestDbClient, resetTestDatabase } from './helpers/testDb.js';

describe('PostgreSQL Innings Summary Pipeline, Leasing, Constraints & History Integration Tests (Section 43)', () => {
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

  it('enforces single-winner claim acquisition, 3-highlight constraint, fallback->AI upgrade, monotonic version, and non-downgrade protection', async () => {
    const match = await db.match.findUniqueOrThrow({ where: { id: 'demo' } });
    const cycle = await db.matchCycle.findFirstOrThrow({
      where: { matchId: 'demo' },
      orderBy: { cycleNumber: 'desc' },
    });
    const inn1 = await db.innings.findFirstOrThrow({
      where: { cycleId: cycle.id, inningsNumber: 1 },
      include: { battingTeam: true },
    });

    await db.innings.update({
      where: { id: inn1.id },
      data: {
        status: 'COMPLETED',
        totalRuns: 176,
        wickets: 5,
        legalBalls: 120,
        completedAt: new Date(),
      },
    });

    const loaded = await loadCompletedInningsForSummary(inn1.id, db);
    expect(loaded).not.toBeNull();
    expect(loaded!.runs).toBe(176);

    // Concurrent lease claims: strictly 1 acquires
    const [claimA, claimB] = await Promise.all([
      acquireInningsSummaryClaim(
        { inningsId: inn1.id, claimToken: 'sum:worker-a', leaseMs: 15_000 },
        db,
      ),
      acquireInningsSummaryClaim(
        { inningsId: inn1.id, claimToken: 'sum:worker-b', leaseMs: 15_000 },
        db,
      ),
    ]);
    const acquiredToken = claimA === 'ACQUIRED' ? 'sum:worker-a' : 'sum:worker-b';
    expect([claimA, claimB].filter((r) => r === 'ACQUIRED')).toHaveLength(1);

    // Persist fallback first
    const fb = await persistFallbackInningsSummaryTransactional(
      {
        inningsId: inn1.id,
        claimToken: acquiredToken,
        matchId: match.id,
        cycleNumber: cycle.cycleNumber,
        inningsNumber: 1,
        teamName: inn1.battingTeam.name,
        runs: 176,
        wickets: 5,
        overs: '20.0',
        summary: `${inn1.battingTeam.name} scored 176/5 in 20.0 overs.`,
        highlights: ['Fallback H1', 'Fallback H2', 'Fallback H3'],
        sourceSeq: 120,
        sourceFacts: { runs: 176 },
        errorCode: 'PROVIDER_TIMEOUT',
        nextRetryAt: new Date(Date.now() - 1000),
      },
      db,
    );
    expect(fb.persisted).toBe(true);
    expect(fb.version).toBe(1);

    // Recovery scan detects fallback eligible for AI upgrade
    const needsRecovery = await findCompletedInningsNeedingSummaryRecovery(
      { limit: 10, includeFallback: true },
      db,
    );
    expect(needsRecovery.some((r) => r.inningsId === inn1.id)).toBe(true);

    // Upgrade claim -> persist AI v2
    const upgradeClaim = await acquireInningsSummaryClaim(
      {
        inningsId: inn1.id,
        claimToken: 'sum:upgrade',
        leaseMs: 15_000,
        allowUpgradeFallback: true,
      },
      db,
    );
    expect(upgradeClaim).toBe('ACQUIRED');

    const aiRes = await persistAiInningsSummaryTransactional(
      {
        inningsId: inn1.id,
        claimToken: 'sum:upgrade',
        matchId: match.id,
        cycleNumber: cycle.cycleNumber,
        inningsNumber: 1,
        teamName: inn1.battingTeam.name,
        runs: 176,
        wickets: 5,
        overs: '20.0',
        summary: `${inn1.battingTeam.name} finished strongly at 176/5 in 20.0 overs.`,
        highlights: ['AI Highlight 1', 'AI Highlight 2', 'AI Highlight 3'],
        sourceSeq: 120,
        sourceFacts: { runs: 176 },
        modelName: 'llama-3.1-8b-instant',
        inputTokens: 110,
        outputTokens: 60,
        latencyMs: 140,
      },
      db,
    );
    expect(aiRes.persisted).toBe(true);
    expect(aiRes.version).toBe(2);

    // Subsequent claim refuses overwriting completed AI summary
    const postClaim = await acquireInningsSummaryClaim(
      { inningsId: inn1.id, claimToken: 'sum:late', leaseMs: 15_000, allowUpgradeFallback: true },
      db,
    );
    expect(postClaim).toBe('ALREADY_COMPLETED');

    const latest = await findMatchSummaryRecord(
      { matchId: 'demo', cycle: cycle.cycleNumber, innings: 1 },
      db,
    );
    expect(latest?.status).toBe('COMPLETED');
    expect(latest?.source).toBe('AI');
    expect(latest?.highlights).toEqual(['AI Highlight 1', 'AI Highlight 2', 'AI Highlight 3']);

    const history = await findMatchSummariesHistory({ matchId: 'demo', limit: 10, offset: 0 }, db);
    expect(history.total).toBe(1);

    const stats = await getSummaryDatabaseStats(db);
    expect(stats.completedAiSummaries).toBe(1);
    expect(stats.threeHighlightComplianceRate).toBe(1);
  });

  it('injects bounded connection_limit into DATABASE_URL cleanly when absent', () => {
    const bounded = resolveBoundedDatabaseUrl(
      'postgresql://u:p@localhost:5432/krikbuzz?schema=public',
      '8',
    );
    expect(bounded).toContain('connection_limit=8');
    const preserved = resolveBoundedDatabaseUrl(
      'postgresql://u:p@localhost:5432/krikbuzz?connection_limit=15',
      '8',
    );
    expect(preserved).toContain('connection_limit=15');
  });
});
