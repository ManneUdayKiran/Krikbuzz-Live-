import { randomUUID } from 'node:crypto';
import type {
  ChatHistoryResponse,
  ChatMessageDto,
  ChatReplySummary,
  ModerationCategory,
} from '@krikbuzz/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../client.js';
import type { ApprovedChatMessageRecord } from '../types/index.js';
import { toSafeSeqNumber } from '../utils/serialization.js';
import { type DbClient, runInTransaction } from '../utils/transaction.js';

export type ChatRepositoryErrorCode =
  | 'MATCH_NOT_FOUND'
  | 'USER_NOT_FOUND'
  | 'INVALID_REPLY_TARGET'
  | 'CLIENT_MESSAGE_CONFLICT'
  | 'VALIDATION_ERROR';

export class ChatRepositoryError extends Error {
  public readonly statusCode: number;
  public readonly code: ChatRepositoryErrorCode;

  constructor(statusCode: number, code: ChatRepositoryErrorCode, message: string) {
    super(message);
    this.name = 'ChatRepositoryError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const REPLY_PREVIEW_MAX_CHARS = 140;

function formatReplyPreviewText(text: string): string {
  const chars = Array.from(text);
  if (chars.length <= REPLY_PREVIEW_MAX_CHARS) {
    return text;
  }
  return `${chars.slice(0, REPLY_PREVIEW_MAX_CHARS - 1).join('')}…`;
}

function mapReplyRelation(row: {
  replyToId: string | null;
  replyTo: {
    id: string;
    matchId: string;
    moderationStatus: string;
    deletedAt: Date | null;
    text: string;
    user: { name: string };
  } | null;
}): ChatReplySummary | null {
  if (!row.replyToId) {
    return null;
  }

  if (
    !row.replyTo ||
    row.replyTo.moderationStatus !== 'APPROVED' ||
    row.replyTo.deletedAt !== null
  ) {
    return {
      id: row.replyToId,
      name: 'Unavailable',
      text: 'Original message unavailable.',
    };
  }

  return {
    id: row.replyTo.id,
    name: row.replyTo.user.name,
    text: formatReplyPreviewText(row.replyTo.text),
  };
}

function mapChatRecordToDto(row: {
  id: string;
  matchId: string;
  chatSeq: bigint;
  text: string;
  createdAt: Date;
  replyToId: string | null;
  user: { id: string; name: string };
  replyTo: {
    id: string;
    matchId: string;
    moderationStatus: string;
    deletedAt: Date | null;
    text: string;
    user: { name: string };
  } | null;
}): ChatMessageDto {
  return {
    id: row.id,
    matchId: row.matchId,
    chatSeq: toSafeSeqNumber(row.chatSeq),
    user: {
      id: row.user.id,
      name: row.user.name,
    },
    text: row.text,
    replyTo: mapReplyRelation(row),
    createdAt: row.createdAt.toISOString(),
  };
}

const chatMessageSelect = {
  id: true,
  matchId: true,
  chatSeq: true,
  text: true,
  createdAt: true,
  replyToId: true,
  clientMessageId: true,
  user: {
    select: {
      id: true,
      name: true,
    },
  },
  replyTo: {
    select: {
      id: true,
      matchId: true,
      moderationStatus: true,
      deletedAt: true,
      text: true,
      user: {
        select: {
          name: true,
        },
      },
    },
  },
} as const;

/**
 * Legacy helper retained for backward-compatible integration checks (returns ascending latest rows).
 */
export async function findRecentApprovedMessages(
  matchId: string,
  limit = 50,
  client: DbClient = prisma,
): Promise<ApprovedChatMessageRecord[]> {
  const safeLimit = Math.max(1, Math.min(limit, 200));

  const latestDesc = await client.chatMessage.findMany({
    where: {
      matchId,
      moderationStatus: 'APPROVED',
      deletedAt: null,
    },
    select: {
      id: true,
      matchId: true,
      userId: true,
      text: true,
      moderationStatus: true,
      createdAt: true,
      approvedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          role: true,
        },
      },
    },
    orderBy: [{ chatSeq: 'desc' }, { createdAt: 'desc' }],
    take: safeLimit,
  });

  return latestDesc.reverse();
}

export async function assertChatTargetValid(params: {
  matchId: string;
  replyToId?: string;
  client?: DbClient;
}): Promise<void> {
  const db = params.client ?? prisma;
  const match = await db.match.findUnique({
    where: { id: params.matchId },
    select: { id: true },
  });

  if (!match) {
    throw new ChatRepositoryError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" not found`);
  }

  if (params.replyToId) {
    const parent = await db.chatMessage.findUnique({
      where: { id: params.replyToId },
      select: {
        id: true,
        matchId: true,
        moderationStatus: true,
        deletedAt: true,
      },
    });

    if (
      !parent ||
      parent.matchId !== params.matchId ||
      parent.moderationStatus !== 'APPROVED' ||
      parent.deletedAt !== null
    ) {
      throw new ChatRepositoryError(
        400,
        'INVALID_REPLY_TARGET',
        'Reply target does not exist as an approved message in this match',
      );
    }
  }
}

export async function findExistingIdempotentChatMessage(params: {
  matchId: string;
  userId: string;
  clientMessageId: string;
  text: string;
  replyToId?: string;
  client?: DbClient;
}): Promise<ChatMessageDto | null> {
  const db = params.client ?? prisma;
  const existing = await db.chatMessage.findFirst({
    where: {
      userId: params.userId,
      matchId: params.matchId,
      clientMessageId: params.clientMessageId,
    },
    select: chatMessageSelect,
  });

  if (!existing) {
    return null;
  }

  const sameText = existing.text === params.text;
  const sameReply = (existing.replyToId ?? undefined) === (params.replyToId ?? undefined);
  if (!sameText || !sameReply) {
    throw new ChatRepositoryError(
      409,
      'CLIENT_MESSAGE_CONFLICT',
      'clientMessageId was already used for a different message payload',
    );
  }

  return mapChatRecordToDto(existing);
}

interface CounterRow {
  last_chat_seq: bigint;
}

export async function createApprovedChatMessageTransactional(params: {
  matchId: string;
  userId: string;
  text: string;
  moderationCategory: ModerationCategory;
  replyToId?: string;
  clientMessageId?: string;
  client?: DbClient;
}): Promise<{ message: ChatMessageDto; deduplicated: boolean }> {
  const rootClient = params.client ?? prisma;

  const execInTx = async (tx: Prisma.TransactionClient) => {
    if (params.clientMessageId) {
      const replay = await findExistingIdempotentChatMessage({
        matchId: params.matchId,
        userId: params.userId,
        clientMessageId: params.clientMessageId,
        text: params.text,
        replyToId: params.replyToId,
        client: tx,
      });
      if (replay) {
        return { message: replay, deduplicated: true };
      }
    }

    await assertChatTargetValid({
      matchId: params.matchId,
      replyToId: params.replyToId,
      client: tx,
    });

    const user = await tx.user.findUnique({
      where: { id: params.userId },
      select: { id: true, isActive: true },
    });
    if (!user || !user.isActive) {
      throw new ChatRepositoryError(404, 'USER_NOT_FOUND', 'User account not found or inactive');
    }

    // Allocate monotonic per-match chat sequence on match_chat_counters without locking matches row.
    const counterRows = await tx.$queryRaw<CounterRow[]>`
      INSERT INTO match_chat_counters (match_id, last_chat_seq, updated_at)
      VALUES (${params.matchId}, 1, NOW())
      ON CONFLICT (match_id)
      DO UPDATE SET last_chat_seq = match_chat_counters.last_chat_seq + 1,
                    updated_at = NOW()
      RETURNING last_chat_seq
    `;
    const allocatedSeq = counterRows[0]?.last_chat_seq;
    if (!allocatedSeq || allocatedSeq <= 0n) {
      throw new Error('Failed to allocate chat sequence');
    }

    const messageId = randomUUID();
    const approvedAt = new Date();

    const created = await tx.chatMessage.create({
      data: {
        id: messageId,
        matchId: params.matchId,
        userId: params.userId,
        chatSeq: allocatedSeq,
        text: params.text,
        moderationStatus: 'APPROVED',
        moderationCategory: params.moderationCategory,
        replyToId: params.replyToId ?? null,
        clientMessageId: params.clientMessageId ?? null,
        createdAt: approvedAt,
        approvedAt,
      },
      select: chatMessageSelect,
    });

    const dto = mapChatRecordToDto(created);

    await tx.outboxEvent.create({
      data: {
        matchId: params.matchId,
        eventType: 'CHAT_APPROVED',
        aggregateId: dto.id,
        idempotencyKey: `chat:${dto.id}:approved`,
        seq: null,
        payload: {
          id: dto.id,
          matchId: dto.matchId,
          chatSeq: dto.chatSeq,
          user: dto.user,
          text: dto.text,
          replyTo: dto.replyTo,
          createdAt: dto.createdAt,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return { message: dto, deduplicated: false };
  };

  try {
    return await runInTransaction(execInTx, rootClient);
  } catch (error) {
    if (
      params.clientMessageId &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const raced = await findExistingIdempotentChatMessage({
        matchId: params.matchId,
        userId: params.userId,
        clientMessageId: params.clientMessageId,
        text: params.text,
        replyToId: params.replyToId,
        client: rootClient,
      });
      if (raced) {
        return { message: raced, deduplicated: true };
      }
    }
    throw error;
  }
}

export async function findApprovedChatHistory(params: {
  matchId: string;
  before?: number;
  since?: number;
  limit?: number;
  client?: DbClient;
}): Promise<ChatHistoryResponse> {
  const db = params.client ?? prisma;

  const match = await db.match.findUnique({
    where: { id: params.matchId },
    select: {
      id: true,
      chatCounter: {
        select: { lastChatSeq: true },
      },
    },
  });

  if (!match) {
    throw new ChatRepositoryError(404, 'MATCH_NOT_FOUND', `Match "${params.matchId}" not found`);
  }

  const latestChatSeq = match.chatCounter ? toSafeSeqNumber(match.chatCounter.lastChatSeq) : 0;
  const safeLimit = Math.max(1, Math.min(params.limit ?? 50, 100));

  if (params.before !== undefined && params.since !== undefined) {
    throw new ChatRepositoryError(
      400,
      'VALIDATION_ERROR',
      'Cannot specify both "before" and "since" query parameters',
    );
  }

  if (params.since !== undefined) {
    const rows = await db.chatMessage.findMany({
      where: {
        matchId: params.matchId,
        moderationStatus: 'APPROVED',
        deletedAt: null,
        chatSeq: { gt: BigInt(params.since) },
      },
      select: chatMessageSelect,
      orderBy: [{ chatSeq: 'asc' }],
      take: safeLimit + 1,
    });

    const hasMore = rows.length > safeLimit;
    const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
    return {
      messages: pageRows.map(mapChatRecordToDto),
      hasMore,
      latestChatSeq,
    };
  }

  const rowsDesc = await db.chatMessage.findMany({
    where: {
      matchId: params.matchId,
      moderationStatus: 'APPROVED',
      deletedAt: null,
      ...(params.before !== undefined ? { chatSeq: { lt: BigInt(params.before) } } : {}),
    },
    select: chatMessageSelect,
    orderBy: [{ chatSeq: 'desc' }],
    take: safeLimit + 1,
  });

  const hasMore = rowsDesc.length > safeLimit;
  const trimmedDesc = hasMore ? rowsDesc.slice(0, safeLimit) : rowsDesc;
  const chronological = trimmedDesc.reverse();

  return {
    messages: chronological.map(mapChatRecordToDto),
    hasMore,
    latestChatSeq,
  };
}
