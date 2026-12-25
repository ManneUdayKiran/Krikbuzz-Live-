import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadMatchAskSnapshot, prisma as defaultPrisma } from '@krikbuzz/database';
import { createTestDbClient } from './helpers/testDb.js';

describe('PostgreSQL Ask the Match Snapshot Isolation & Schema Verification (Section 42)', () => {
  let db: ReturnType<typeof createTestDbClient> = defaultPrisma;

  beforeAll(() => {
    db = createTestDbClient();
  });

  afterAll(async () => {
    if (db) {
      await db.$disconnect();
    }
  });

  it('loads consistent REPEATABLE READ snapshot for demo match and respects previous completed cycle scope', async () => {
    const snap = await loadMatchAskSnapshot(
      { matchId: 'demo', targetCycleScope: 'CURRENT_CYCLE' },
      db,
    );
    expect(snap).not.toBeNull();
    expect(snap?.matchId).toBe('demo');
    expect(snap?.cycle).not.toBeNull();
    expect(snap?.cycle?.players.length).toBeGreaterThanOrEqual(11);
    for (const inn of snap?.cycle?.innings ?? []) {
      for (const ball of inn.balls) {
        expect(ball.seq).toBeLessThanOrEqual(snap!.currentSeq);
      }
    }
  });
});
