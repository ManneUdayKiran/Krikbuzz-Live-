import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ChatRepositoryError,
  createApprovedChatMessageTransactional,
  findApprovedChatHistory,
  type PrismaClient,
} from '../src/index.js';
import { seedDatabase } from '../prisma/seed.js';
import { createTestDbClient, resetTestDatabase } from './helpers/testDb.js';

describe('PostgreSQL Fan Chat Integration & Sequence Concurrency Tests (Module 8)', () => {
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

  it('allocates contiguous chatSeq under concurrency without modifying Match.currentSeq and writes atomic outbox rows', async () => {
    const fan = await db.user.create({
      data: {
        name: 'Chat Tester',
        email: 'chat-seq@example.com',
        passwordHash: 'hash',
      },
    });

    const beforeMatch = await db.match.findUniqueOrThrow({ where: { id: 'demo' } });

    const results = await Promise.all(
      Array.from({ length: 15 }, (_, idx) =>
        createApprovedChatMessageTransactional({
          matchId: 'demo',
          userId: fan.id,
          text: `Concurrent cheering message #${idx + 1}`,
          moderationCategory: 'SAFE',
          client: db,
        }),
      ),
    );

    const seqs = results.map((r) => r.message.chatSeq).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));

    const afterMatch = await db.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(afterMatch.currentSeq).toBe(beforeMatch.currentSeq);

    const outboxCount = await db.outboxEvent.count({
      where: { matchId: 'demo', eventType: 'CHAT_APPROVED' },
    });
    expect(outboxCount).toBe(15);
  });

  it('enforces clientMessageId idempotency, rejects mismatched reuse, validates replies, and paginates with before/since cursors', async () => {
    const fanA = await db.user.create({
      data: { name: 'Fan Alpha', email: 'alpha-chat@example.com', passwordHash: 'h' },
    });
    const fanB = await db.user.create({
      data: { name: 'Fan Beta', email: 'beta-chat@example.com', passwordHash: 'h' },
    });

    const first = await createApprovedChatMessageTransactional({
      matchId: 'demo',
      userId: fanA.id,
      text: 'Six over deep midwicket!',
      moderationCategory: 'SAFE',
      clientMessageId: 'cid-abc',
      client: db,
    });
    expect(first.deduplicated).toBe(false);

    const replay = await createApprovedChatMessageTransactional({
      matchId: 'demo',
      userId: fanA.id,
      text: 'Six over deep midwicket!',
      moderationCategory: 'SAFE',
      clientMessageId: 'cid-abc',
      client: db,
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.message.id).toBe(first.message.id);

    await expect(
      createApprovedChatMessageTransactional({
        matchId: 'demo',
        userId: fanA.id,
        text: 'Different text reusing ID',
        moderationCategory: 'SAFE',
        clientMessageId: 'cid-abc',
        client: db,
      }),
    ).rejects.toBeInstanceOf(ChatRepositoryError);

    const reply = await createApprovedChatMessageTransactional({
      matchId: 'demo',
      userId: fanB.id,
      text: 'చాలా బాగా ఆడుతున్నాడు! 👏',
      moderationCategory: 'SAFE',
      replyToId: first.message.id,
      client: db,
    });
    expect(reply.message.replyTo?.id).toBe(first.message.id);

    const latestPage = await findApprovedChatHistory({
      matchId: 'demo',
      limit: 1,
      client: db,
    });
    expect(latestPage.messages).toHaveLength(1);
    expect(latestPage.messages[0]?.id).toBe(reply.message.id);
    expect(latestPage.hasMore).toBe(true);
    expect(latestPage.latestChatSeq).toBe(2);

    const olderPage = await findApprovedChatHistory({
      matchId: 'demo',
      before: reply.message.chatSeq,
      limit: 10,
      client: db,
    });
    expect(olderPage.messages).toHaveLength(1);
    expect(olderPage.messages[0]?.id).toBe(first.message.id);

    const recoveryPage = await findApprovedChatHistory({
      matchId: 'demo',
      since: 1,
      limit: 10,
      client: db,
    });
    expect(recoveryPage.messages).toHaveLength(1);
    expect(recoveryPage.messages[0]?.id).toBe(reply.message.id);
  });
});
