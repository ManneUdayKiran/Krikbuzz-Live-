import type { Prisma } from '@prisma/client';
import { prisma } from '../client.js';
import { toBallEventPayload, type BallEventPayload } from '../mappers/ball-event.mapper.js';
import type { BallRecord, BallReplayOptions } from '../types/index.js';
import type { DbClient } from '../utils/transaction.js';

const DEFAULT_REPLAY_BATCH_SIZE = 1000;

/**
 * Returns every delivery for `matchId` with `seq > sinceSeq` in strictly ascending `seq` order.
 * Internally streams in bounded cursor batches so large catch-up replays do not trigger a single
 * oversized query while still returning the complete replay slice required by the REST/WS contract.
 */
export async function findBallsSince(
  matchId: string,
  sinceSeq: bigint,
  options: BallReplayOptions = {},
  client: DbClient = prisma,
): Promise<BallRecord[]> {
  const batchSize = Math.max(1, options.batchSize ?? DEFAULT_REPLAY_BATCH_SIZE);
  const allBalls: BallRecord[] = [];
  let cursor = sinceSeq;

  while (true) {
    const batch = await client.ball.findMany({
      where: {
        matchId,
        seq: { gt: cursor },
      },
      orderBy: { seq: 'asc' },
      take: batchSize,
    });

    if (batch.length === 0) {
      break;
    }

    allBalls.push(...batch);
    const lastBall = batch[batch.length - 1];
    if (!lastBall || batch.length < batchSize) {
      break;
    }
    cursor = lastBall.seq;
  }

  return allBalls;
}

export async function findRecentBalls(
  inningsId: string,
  limit = 20,
  client: DbClient = prisma,
): Promise<BallRecord[]> {
  const safeLimit = Math.max(1, Math.min(limit, 200));
  return client.ball.findMany({
    where: { inningsId },
    orderBy: { seq: 'desc' },
    take: safeLimit,
  });
}

export async function countBallsForMatch(
  matchId: string,
  client: DbClient = prisma,
): Promise<number> {
  return client.ball.count({
    where: { matchId },
  });
}

/**
 * Atomically increments and returns `matches.current_seq` inside an active database transaction.
 * Because the UPDATE acquires a row lock on the match row for the duration of the transaction,
 * concurrent callers serialize safely and a rolled-back transaction restores `current_seq`.
 */
export async function allocateNextSequence(
  matchId: string,
  tx: Prisma.TransactionClient,
): Promise<bigint> {
  const rows = await tx.$queryRaw<Array<{ current_seq: bigint }>>`
    UPDATE matches
    SET current_seq = current_seq + 1,
        updated_at = NOW()
    WHERE id = ${matchId}
    RETURNING current_seq
  `;

  const row = rows[0];
  if (!row) {
    throw new Error(`Cannot allocate sequence: match "${matchId}" was not found`);
  }

  return row.current_seq;
}

export interface BallEventRangeParams {
  matchId: string;
  afterSeq: bigint;
  upToSeq: bigint;
  ballsPerOver?: number;
  batchSize?: number;
}

/**
 * Fetches mapped `BallEventPayload` records in strictly ascending `seq` order within `(afterSeq, upToSeq]`.
 * Used by both WebSocket keyset replay and PostgreSQL gap recovery / reconciliation.
 */
export async function findBallEventRange(
  params: BallEventRangeParams,
  client: DbClient = prisma,
): Promise<{ events: BallEventPayload[]; lastSeq: bigint; hasMore: boolean }> {
  const batchSize = Math.max(1, Math.min(params.batchSize ?? 100, 1000));
  const ballsPerOver = params.ballsPerOver ?? 6;

  const rows = await client.ball.findMany({
    where: {
      matchId: params.matchId,
      seq: {
        gt: params.afterSeq,
        lte: params.upToSeq,
      },
    },
    include: {
      over: { select: { overNumber: true } },
      innings: {
        select: {
          inningsNumber: true,
          cycle: { select: { cycleNumber: true } },
        },
      },
      striker: { select: { name: true } },
      nonStriker: { select: { name: true } },
      bowler: { select: { name: true } },
      dismissedPlayer: { select: { name: true } },
      fielder: { select: { name: true } },
    },
    orderBy: { seq: 'asc' },
    take: batchSize,
  });

  const events = rows.map((row) =>
    toBallEventPayload(row, {
      cycleNumber: row.innings.cycle.cycleNumber,
      inningsNumber: row.innings.inningsNumber,
      overNumber: row.over.overNumber,
      ballsPerOver,
      batsmanName: row.striker.name,
      nonStrikerName: row.nonStriker.name,
      bowlerName: row.bowler.name,
      dismissedPlayerName: row.dismissedPlayer?.name ?? null,
      fielderName: row.fielder?.name ?? null,
    }),
  );

  const lastRow = rows[rows.length - 1];
  return {
    events,
    lastSeq: lastRow ? lastRow.seq : params.afterSeq,
    hasMore: rows.length === batchSize,
  };
}

/**
 * Lightweight batch watermark query for active match reconciliation.
 */
export async function findMatchesWatermarks(
  matchIds: string[],
  client: DbClient = prisma,
): Promise<Map<string, { currentSeq: bigint; ballsPerOver: number }>> {
  if (matchIds.length === 0) {
    return new Map();
  }

  const rows = await client.match.findMany({
    where: { id: { in: matchIds } },
    select: {
      id: true,
      currentSeq: true,
      ballsPerOver: true,
    },
  });

  return new Map(
    rows.map((row) => [row.id, { currentSeq: row.currentSeq, ballsPerOver: row.ballsPerOver }]),
  );
}
