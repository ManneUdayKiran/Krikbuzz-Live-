import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type PrismaClient } from '@prisma/client';
import { seedDatabase } from '../prisma/seed.js';
import { allocateNextSequence, findBallsSince } from '../src/repositories/ball.repository.js';
import { findRecentApprovedMessages } from '../src/repositories/chat.repository.js';
import { getLeaderboard } from '../src/repositories/prediction.repository.js';
import {
  isCheckConstraintError,
  isForeignKeyError,
  isUniqueConstraintError,
} from '../src/utils/transaction.js';
import { createTestDbClient, resetTestDatabase, verifyTestDbReady } from './helpers/testDb.js';

async function expectRejectedWith(
  promise: Promise<unknown>,
  predicate: (error: unknown) => boolean,
): Promise<void> {
  try {
    await promise;
    expect.fail('Expected promise to reject with database constraint error');
  } catch (error) {
    expect(predicate(error)).toBe(true);
  }
}

describe('PostgreSQL Constraints & Invariants Integration Tests', () => {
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

  async function getSeedContext() {
    const match = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    const cycle = await prisma.matchCycle.findFirstOrThrow({ where: { matchId: 'demo' } });
    const innings1 = await prisma.innings.findUniqueOrThrow({
      where: { cycleId_inningsNumber: { cycleId: cycle.id, inningsNumber: 1 } },
    });
    const over1 = await prisma.over.findUniqueOrThrow({
      where: { inningsId_overNumber: { inningsId: innings1.id, overNumber: 1 } },
    });
    const over2 = await prisma.over.findUniqueOrThrow({
      where: { inningsId_overNumber: { inningsId: innings1.id, overNumber: 2 } },
    });
    const indiaPlayers = await prisma.player.findMany({
      where: { teamId: match.teamAId },
      orderBy: { defaultBattingPosition: 'asc' },
    });
    const ausPlayers = await prisma.player.findMany({
      where: { teamId: match.teamBId },
      orderBy: { defaultBattingPosition: 'asc' },
    });
    return { match, cycle, innings1, over1, over2, indiaPlayers, ausPlayers };
  }

  describe('User constraints (1–4)', () => {
    it('1 & 4. creates a valid fan user with default role FAN', async () => {
      const user = await prisma.user.create({
        data: {
          name: 'Aarav Fan',
          email: 'aarav@example.com',
          passwordHash: 'argon2id$hashed',
        },
      });
      expect(user.role).toBe('FAN');
      expect(user.isActive).toBe(true);
    });

    it('2. rejects duplicate email', async () => {
      await prisma.user.create({
        data: { name: 'User One', email: 'fan@example.com', passwordHash: 'hash1' },
      });

      await expectRejectedWith(
        prisma.user.create({
          data: { name: 'User Two', email: 'fan@example.com', passwordHash: 'hash2' },
        }),
        isUniqueConstraintError,
      );
    });

    it('3. rejects duplicate email with different casing', async () => {
      await prisma.user.create({
        data: { name: 'User One', email: 'CaseTest@Example.com', passwordHash: 'hash1' },
      });

      await expectRejectedWith(
        prisma.user.create({
          data: { name: 'User Two', email: 'casetest@example.com', passwordHash: 'hash2' },
        }),
        isUniqueConstraintError,
      );
    });
  });

  describe('Match & Cycle constraints (5–8)', () => {
    it('5. demo match exists after seed', async () => {
      const match = await prisma.match.findUnique({ where: { id: 'demo' } });
      expect(match).not.toBeNull();
      expect(match?.isDemo).toBe(true);
    });

    it('6. enforces only one LIVE cycle per match', async () => {
      const { match } = await getSeedContext();
      await expectRejectedWith(
        prisma.matchCycle.create({
          data: {
            matchId: match.id,
            cycleNumber: 2,
            status: 'LIVE',
            firstBattingTeamId: match.teamAId,
          },
        }),
        isUniqueConstraintError,
      );
    });

    it('7. rejects duplicate cycle numbers for the same match', async () => {
      const { match } = await getSeedContext();
      await expectRejectedWith(
        prisma.matchCycle.create({
          data: {
            matchId: match.id,
            cycleNumber: 1,
            status: 'SCHEDULED',
            firstBattingTeamId: match.teamAId,
          },
        }),
        isUniqueConstraintError,
      );
    });

    it('8. rejects match where teamAId and teamBId are identical', async () => {
      const { match } = await getSeedContext();
      await expectRejectedWith(
        prisma.match.create({
          data: {
            id: 'invalid-match',
            title: 'Invalid Self Match',
            teamAId: match.teamAId,
            teamBId: match.teamAId,
          },
        }),
        isCheckConstraintError,
      );
    });
  });

  describe('Innings constraints (9–12)', () => {
    it('9. rejects duplicate innings numbers within a cycle', async () => {
      const { match, cycle } = await getSeedContext();
      await expectRejectedWith(
        prisma.innings.create({
          data: {
            matchId: match.id,
            cycleId: cycle.id,
            inningsNumber: 1,
            battingTeamId: match.teamAId,
            bowlingTeamId: match.teamBId,
          },
        }),
        isUniqueConstraintError,
      );
    });

    it('10. rejects negative innings score', async () => {
      const { innings1 } = await getSeedContext();
      await expectRejectedWith(
        prisma.innings.update({
          where: { id: innings1.id },
          data: { totalRuns: -1 },
        }),
        isCheckConstraintError,
      );
    });

    it('11. rejects more than ten wickets', async () => {
      const { innings1 } = await getSeedContext();
      await expectRejectedWith(
        prisma.innings.update({
          where: { id: innings1.id },
          data: { wickets: 11 },
        }),
        isCheckConstraintError,
      );
    });

    it('12. rejects totalDeliveries less than legalBalls', async () => {
      const { innings1 } = await getSeedContext();
      await expectRejectedWith(
        prisma.innings.update({
          where: { id: innings1.id },
          data: { legalBalls: 5, totalDeliveries: 4 },
        }),
        isCheckConstraintError,
      );
    });
  });

  describe('Over constraints (13–15)', () => {
    it('13. rejects duplicate over numbers within an innings', async () => {
      const { match, innings1 } = await getSeedContext();
      await expectRejectedWith(
        prisma.over.create({
          data: {
            matchId: match.id,
            inningsId: innings1.id,
            overNumber: 1,
          },
        }),
        isUniqueConstraintError,
      );
    });

    it('14. rejects more than six legal balls in an over', async () => {
      const { over1 } = await getSeedContext();
      await expectRejectedWith(
        prisma.over.update({
          where: { id: over1.id },
          data: { legalBalls: 7, totalDeliveries: 7 },
        }),
        isCheckConstraintError,
      );
    });

    it('15. enforces only one IN_PROGRESS over per innings', async () => {
      const { over1, over2 } = await getSeedContext();
      await prisma.over.update({ where: { id: over1.id }, data: { status: 'IN_PROGRESS' } });

      await expectRejectedWith(
        prisma.over.update({ where: { id: over2.id }, data: { status: 'IN_PROGRESS' } }),
        isUniqueConstraintError,
      );
    });
  });

  describe('Ball constraints & replay (16–24)', () => {
    it('16. rejects duplicate sequence within the same match', async () => {
      const { match, innings1, over1, indiaPlayers, ausPlayers } = await getSeedContext();
      const baseBall = {
        matchId: match.id,
        inningsId: innings1.id,
        overId: over1.id,
        strikerId: indiaPlayers[0]!.id,
        nonStrikerId: indiaPlayers[1]!.id,
        bowlerId: ausPlayers[8]!.id,
        runsOffBat: 1,
        totalRuns: 1,
        isLegal: true,
        legalBallNumber: 1,
        inningsRunsAfter: 1,
        inningsWicketsAfter: 0,
        inningsLegalBallsAfter: 1,
      };

      await prisma.ball.create({ data: { ...baseBall, seq: 1n, deliveryNumber: 1 } });

      await expectRejectedWith(
        prisma.ball.create({
          data: { ...baseBall, seq: 1n, deliveryNumber: 2, legalBallNumber: 2 },
        }),
        isUniqueConstraintError,
      );
    });

    it('17, 18 & 19. stores wides and no-balls as separate deliveries and allows multiple wides before a legal ball', async () => {
      const { match, innings1, over1, indiaPlayers, ausPlayers } = await getSeedContext();
      const striker = indiaPlayers[0]!.id;
      const nonStriker = indiaPlayers[1]!.id;
      const bowler = ausPlayers[8]!.id;

      await prisma.$transaction(async (tx) => {
        const seq1 = await allocateNextSequence(match.id, tx);
        await tx.ball.create({
          data: {
            matchId: match.id,
            inningsId: innings1.id,
            overId: over1.id,
            seq: seq1,
            deliveryNumber: 1,
            legalBallNumber: null,
            strikerId: striker,
            nonStrikerId: nonStriker,
            bowlerId: bowler,
            extraType: 'WIDE',
            wideRuns: 1,
            totalRuns: 1,
            isLegal: false,
            inningsRunsAfter: 1,
            inningsWicketsAfter: 0,
            inningsLegalBallsAfter: 0,
          },
        });

        const seq2 = await allocateNextSequence(match.id, tx);
        await tx.ball.create({
          data: {
            matchId: match.id,
            inningsId: innings1.id,
            overId: over1.id,
            seq: seq2,
            deliveryNumber: 2,
            legalBallNumber: null,
            strikerId: striker,
            nonStrikerId: nonStriker,
            bowlerId: bowler,
            extraType: 'WIDE',
            wideRuns: 1,
            totalRuns: 1,
            isLegal: false,
            inningsRunsAfter: 2,
            inningsWicketsAfter: 0,
            inningsLegalBallsAfter: 0,
          },
        });

        const seq3 = await allocateNextSequence(match.id, tx);
        await tx.ball.create({
          data: {
            matchId: match.id,
            inningsId: innings1.id,
            overId: over1.id,
            seq: seq3,
            deliveryNumber: 3,
            legalBallNumber: null,
            strikerId: striker,
            nonStrikerId: nonStriker,
            bowlerId: bowler,
            extraType: 'NO_BALL',
            noBallRuns: 1,
            runsOffBat: 4,
            totalRuns: 5,
            isLegal: false,
            inningsRunsAfter: 7,
            inningsWicketsAfter: 0,
            inningsLegalBallsAfter: 0,
          },
        });

        const seq4 = await allocateNextSequence(match.id, tx);
        await tx.ball.create({
          data: {
            matchId: match.id,
            inningsId: innings1.id,
            overId: over1.id,
            seq: seq4,
            deliveryNumber: 4,
            legalBallNumber: 1,
            strikerId: striker,
            nonStrikerId: nonStriker,
            bowlerId: bowler,
            runsOffBat: 2,
            totalRuns: 2,
            isLegal: true,
            inningsRunsAfter: 9,
            inningsWicketsAfter: 0,
            inningsLegalBallsAfter: 1,
          },
        });
      });

      const balls = await findBallsSince(match.id, 0n, {}, prisma);
      expect(balls).toHaveLength(4);
      expect(balls.map((b) => [b.seq, b.deliveryNumber, b.legalBallNumber, b.extraType])).toEqual([
        [1n, 1, null, 'WIDE'],
        [2n, 2, null, 'WIDE'],
        [3n, 3, null, 'NO_BALL'],
        [4n, 4, 1, 'NONE'],
      ]);
    });

    it('20. rejects invalid totalRuns calculation', async () => {
      const { match, innings1, over1, indiaPlayers, ausPlayers } = await getSeedContext();
      await expectRejectedWith(
        prisma.ball.create({
          data: {
            matchId: match.id,
            inningsId: innings1.id,
            overId: over1.id,
            seq: 1n,
            deliveryNumber: 1,
            legalBallNumber: 1,
            strikerId: indiaPlayers[0]!.id,
            nonStrikerId: indiaPlayers[1]!.id,
            bowlerId: ausPlayers[8]!.id,
            runsOffBat: 4,
            totalRuns: 6,
            isLegal: true,
            inningsRunsAfter: 6,
            inningsWicketsAfter: 0,
            inningsLegalBallsAfter: 1,
          },
        }),
        isCheckConstraintError,
      );
    });

    it('21. allows a no-ball with a valid run-out dismissal', async () => {
      const { match, innings1, over1, indiaPlayers, ausPlayers } = await getSeedContext();
      const ball = await prisma.ball.create({
        data: {
          matchId: match.id,
          inningsId: innings1.id,
          overId: over1.id,
          seq: 1n,
          deliveryNumber: 1,
          legalBallNumber: null,
          strikerId: indiaPlayers[0]!.id,
          nonStrikerId: indiaPlayers[1]!.id,
          bowlerId: ausPlayers[8]!.id,
          extraType: 'NO_BALL',
          noBallRuns: 1,
          runsOffBat: 1,
          totalRuns: 2,
          isLegal: false,
          isWicket: true,
          wicketType: 'RUN_OUT',
          dismissedPlayerId: indiaPlayers[1]!.id,
          fielderId: ausPlayers[7]!.id,
          creditedToBowler: false,
          inningsRunsAfter: 2,
          inningsWicketsAfter: 1,
          inningsLegalBallsAfter: 0,
        },
      });
      expect(ball.isWicket).toBe(true);
      expect(ball.wicketType).toBe('RUN_OUT');
    });

    it('22. rejects mismatched match/innings/over hierarchy references', async () => {
      const { match, innings1, over1, indiaPlayers, ausPlayers } = await getSeedContext();
      await prisma.match.create({
        data: {
          id: 'other-match',
          title: 'Other Match',
          teamAId: match.teamAId,
          teamBId: match.teamBId,
        },
      });

      await expectRejectedWith(
        prisma.ball.create({
          data: {
            matchId: 'other-match',
            inningsId: innings1.id,
            overId: over1.id,
            seq: 1n,
            deliveryNumber: 1,
            legalBallNumber: 1,
            strikerId: indiaPlayers[0]!.id,
            nonStrikerId: indiaPlayers[1]!.id,
            bowlerId: ausPlayers[8]!.id,
            runsOffBat: 0,
            totalRuns: 0,
            isLegal: true,
            inningsRunsAfter: 0,
            inningsWicketsAfter: 0,
            inningsLegalBallsAfter: 1,
          },
        }),
        isForeignKeyError,
      );
    });

    it('23 & 24. replay returns ascending sequences and excludes supplied cursor', async () => {
      const { match, innings1, over1, indiaPlayers, ausPlayers } = await getSeedContext();
      for (const seq of [1n, 2n, 3n]) {
        await prisma.ball.create({
          data: {
            matchId: match.id,
            inningsId: innings1.id,
            overId: over1.id,
            seq,
            deliveryNumber: Number(seq),
            legalBallNumber: Number(seq),
            strikerId: indiaPlayers[0]!.id,
            nonStrikerId: indiaPlayers[1]!.id,
            bowlerId: ausPlayers[8]!.id,
            totalRuns: 1,
            runsOffBat: 1,
            isLegal: true,
            inningsRunsAfter: Number(seq),
            inningsWicketsAfter: 0,
            inningsLegalBallsAfter: Number(seq),
          },
        });
      }

      const replayed = await findBallsSince(match.id, 1n, { batchSize: 1 }, prisma);
      expect(replayed.map((b) => b.seq)).toEqual([2n, 3n]);
    });
  });

  describe('Prediction & Leaderboard constraints (29–35)', () => {
    it('29, 30 & 31. enforces unique (userId, overId) while allowing multiple users/overs', async () => {
      const { over1, over2 } = await getSeedContext();
      const user1 = await prisma.user.create({
        data: { name: 'Fan 1', email: 'fan1@example.com', passwordHash: 'h1' },
      });
      const user2 = await prisma.user.create({
        data: { name: 'Fan 2', email: 'fan2@example.com', passwordHash: 'h2' },
      });

      await prisma.prediction.create({
        data: { userId: user1.id, overId: over1.id, bucket: 'ZERO_TO_FIVE' },
      });
      await prisma.prediction.create({
        data: { userId: user2.id, overId: over1.id, bucket: 'SIX_TO_TEN' },
      });
      await prisma.prediction.create({
        data: { userId: user1.id, overId: over2.id, bucket: 'ELEVEN_PLUS' },
      });

      await expectRejectedWith(
        prisma.prediction.create({
          data: { userId: user1.id, overId: over1.id, bucket: 'ELEVEN_PLUS' },
        }),
        isUniqueConstraintError,
      );
    });

    it('32. rejects invalid awarded points outside {0, 3, 10}', async () => {
      const { over1 } = await getSeedContext();
      const user = await prisma.user.create({
        data: { name: 'Fan', email: 'points@example.com', passwordHash: 'h1' },
      });

      await expectRejectedWith(
        prisma.prediction.create({
          data: {
            userId: user.id,
            overId: over1.id,
            bucket: 'SIX_TO_TEN',
            status: 'SCORED',
            points: 5,
            scoredAt: new Date(),
          },
        }),
        isCheckConstraintError,
      );
    });

    it('33, 34 & 35. excludes unscored and VOID predictions and aggregates leaderboard accurately', async () => {
      const { match, over1, over2 } = await getSeedContext();
      const u1 = await prisma.user.create({
        data: { name: 'Alice', email: 'alice@example.com', passwordHash: 'secret1' },
      });
      const u2 = await prisma.user.create({
        data: { name: 'Bob', email: 'bob@example.com', passwordHash: 'secret2' },
      });
      const u3 = await prisma.user.create({
        data: { name: 'Charlie', email: 'charlie@example.com', passwordHash: 'secret3' },
      });

      await prisma.prediction.createMany({
        data: [
          {
            userId: u1.id,
            overId: over1.id,
            bucket: 'SIX_TO_TEN',
            status: 'SCORED',
            points: 10,
            scoredAt: new Date(),
          },
          {
            userId: u1.id,
            overId: over2.id,
            bucket: 'ZERO_TO_FIVE',
            status: 'SCORED',
            points: 3,
            scoredAt: new Date(),
          },
          {
            userId: u2.id,
            overId: over1.id,
            bucket: 'ZERO_TO_FIVE',
            status: 'SCORED',
            points: 3,
            scoredAt: new Date(),
          },
          { userId: u2.id, overId: over2.id, bucket: 'SIX_TO_TEN', status: 'SUBMITTED' },
          { userId: u3.id, overId: over1.id, bucket: 'ELEVEN_PLUS', status: 'VOID' },
        ],
      });

      const leaderboard = await getLeaderboard({ matchId: match.id }, prisma);
      expect(leaderboard).toEqual([
        {
          userId: u1.id,
          displayName: 'Alice',
          totalPoints: 13,
          correctPredictions: 1,
          adjacentPredictions: 1,
          totalScoredPredictions: 2,
          accuracy: 50,
          rank: 1,
        },
        {
          userId: u2.id,
          displayName: 'Bob',
          totalPoints: 3,
          correctPredictions: 0,
          adjacentPredictions: 1,
          totalScoredPredictions: 1,
          accuracy: 0,
          rank: 2,
        },
      ]);
    });
  });

  describe('Chat constraints (36–38)', () => {
    it('36. rejects empty or whitespace-only chat message', async () => {
      const { match } = await getSeedContext();
      const user = await prisma.user.create({
        data: { name: 'Chatter', email: 'chat1@example.com', passwordHash: 'h1' },
      });

      await expectRejectedWith(
        prisma.chatMessage.create({
          data: { matchId: match.id, userId: user.id, text: '   ' },
        }),
        isCheckConstraintError,
      );
    });

    it('37. rejects message exceeding 500 characters', async () => {
      const { match } = await getSeedContext();
      const user = await prisma.user.create({
        data: { name: 'Chatter', email: 'chat2@example.com', passwordHash: 'h1' },
      });

      await expect(
        prisma.chatMessage.create({
          data: { matchId: match.id, userId: user.id, text: 'x'.repeat(501) },
        }),
      ).rejects.toThrow();
    });

    it('38. excludes rejected messages from approved chat history', async () => {
      const { match } = await getSeedContext();
      const user = await prisma.user.create({
        data: { name: 'Chatter', email: 'chat3@example.com', passwordHash: 'h1' },
      });

      await prisma.chatMessage.create({
        data: {
          matchId: match.id,
          userId: user.id,
          text: 'Great bowling!',
          moderationStatus: 'APPROVED',
          approvedAt: new Date(),
        },
      });
      await prisma.chatMessage.create({
        data: {
          matchId: match.id,
          userId: user.id,
          text: 'Blocked',
          moderationStatus: 'REJECTED',
        },
      });

      const messages = await findRecentApprovedMessages(match.id, 50, prisma);
      expect(messages).toHaveLength(1);
      expect(messages[0]?.text).toBe('Great bowling!');
    });
  });

  describe('Outbox & Innings Summary constraints (47–51)', () => {
    it('47 & 48. rejects duplicate idempotencyKey while allowing multiple event types per delivery', async () => {
      const { match } = await getSeedContext();

      await prisma.outboxEvent.create({
        data: {
          matchId: match.id,
          eventType: 'BALL_CREATED',
          aggregateId: 'ball-1',
          idempotencyKey: 'demo:1:BALL_CREATED',
          seq: 1n,
          payload: { seq: 1 },
        },
      });

      await prisma.outboxEvent.create({
        data: {
          matchId: match.id,
          eventType: 'COMMENTARY_REQUESTED',
          aggregateId: 'ball-1',
          idempotencyKey: 'demo:1:COMMENTARY_REQUESTED',
          seq: 1n,
          payload: { seq: 1 },
        },
      });

      await expectRejectedWith(
        prisma.outboxEvent.create({
          data: {
            matchId: match.id,
            eventType: 'BALL_CREATED',
            aggregateId: 'ball-1',
            idempotencyKey: 'demo:1:BALL_CREATED',
            seq: 1n,
            payload: { seq: 1 },
          },
        }),
        isUniqueConstraintError,
      );
    });

    it('49. rejects negative outbox retry attempts', async () => {
      const { match } = await getSeedContext();
      await expectRejectedWith(
        prisma.outboxEvent.create({
          data: {
            matchId: match.id,
            eventType: 'BALL_CREATED',
            aggregateId: 'ball-1',
            idempotencyKey: 'demo:1:NEG',
            payload: {},
            attempts: -1,
          },
        }),
        isCheckConstraintError,
      );
    });

    it('50 & 51. enforces unique summary per innings and exactly 3 highlights when completed', async () => {
      const { innings1 } = await getSeedContext();

      await expectRejectedWith(
        prisma.inningsSummary.create({
          data: {
            inningsId: innings1.id,
            status: 'COMPLETED',
            summary: 'India posted a strong total.',
            highlights: ['Only one highlight', 'Only two'],
            generatedAt: new Date(),
          },
        }),
        isCheckConstraintError,
      );

      await prisma.inningsSummary.create({
        data: {
          inningsId: innings1.id,
          status: 'COMPLETED',
          summary: 'India posted a strong total.',
          highlights: ['Highlight 1', 'Highlight 2', 'Highlight 3'],
          generatedAt: new Date(),
        },
      });

      await expectRejectedWith(
        prisma.inningsSummary.create({
          data: {
            inningsId: innings1.id,
            status: 'PENDING',
          },
        }),
        isUniqueConstraintError,
      );
    });
  });
});
