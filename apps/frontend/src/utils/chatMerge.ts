import type { ChatMessageDto } from '@krikbuzz/shared';

const MAX_RETAINED_CHAT_MESSAGES = 400;

/**
 * Merges incoming chat messages with an existing match list:
 * - strictly deduplicates by persisted message ID
 * - orders deterministically by ascending committed `chatSeq`, then `createdAt`, then `id`
 * - bounds total retained rows to keep long-running browser tabs responsive
 */
export function mergeAndDeduplicateChatMessages(
  existing: readonly ChatMessageDto[],
  incoming: readonly ChatMessageDto[],
  maxRetained = MAX_RETAINED_CHAT_MESSAGES,
): ChatMessageDto[] {
  const byId = new Map<string, ChatMessageDto>();

  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    byId.set(item.id, item);
  }

  const sorted = Array.from(byId.values()).sort((a, b) => {
    if (a.chatSeq !== b.chatSeq) {
      return a.chatSeq - b.chatSeq;
    }
    const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (Number.isFinite(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return a.id.localeCompare(b.id);
  });

  if (sorted.length > maxRetained) {
    return sorted.slice(sorted.length - maxRetained);
  }

  return sorted;
}

export function getHighestChatSeq(messages: readonly ChatMessageDto[]): number {
  let maxSeq = 0;
  for (const msg of messages) {
    if (msg.chatSeq > maxSeq) {
      maxSeq = msg.chatSeq;
    }
  }
  return maxSeq;
}
