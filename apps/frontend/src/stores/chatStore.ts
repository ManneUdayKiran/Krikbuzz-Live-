import type { ChatMessageDto } from '@krikbuzz/shared';
import { create } from 'zustand';
import { getHighestChatSeq, mergeAndDeduplicateChatMessages } from '../utils/chatMerge';

export interface PendingPrivateMessage {
  clientMessageId: string;
  text: string;
  createdAt: string;
}

export interface MatchChatBucketState {
  messages: ChatMessageDto[];
  bufferedLive: ChatMessageDto[];
  hasMoreOlder: boolean;
  latestChatSeq: number;
  isInitialLoaded: boolean;
  isLoadingInitial: boolean;
  isRecovering: boolean;
  unreadCount: number;
  connectedSessions: number | null;
  pendingSends: PendingPrivateMessage[];
}

function createEmptyBucket(): MatchChatBucketState {
  return {
    messages: [],
    bufferedLive: [],
    hasMoreOlder: false,
    latestChatSeq: 0,
    isInitialLoaded: false,
    isLoadingInitial: false,
    isRecovering: false,
    unreadCount: 0,
    connectedSessions: null,
    pendingSends: [],
  };
}

interface ChatStoreState {
  matches: Record<string, MatchChatBucketState>;

  beginInitialLoad: (matchId: string) => void;
  completeInitialLoad: (
    matchId: string,
    payload: { messages: ChatMessageDto[]; hasMore: boolean; latestChatSeq: number },
  ) => void;
  prependOlderHistory: (
    matchId: string,
    payload: { messages: ChatMessageDto[]; hasMore: boolean },
  ) => void;
  beginRecovery: (matchId: string) => void;
  completeRecovery: (
    matchId: string,
    payload: { messages: ChatMessageDto[]; latestChatSeq: number },
  ) => void;
  receiveWebSocketChat: (matchId: string, message: ChatMessageDto) => void;
  hideWebSocketChat: (matchId: string, messageId: string) => void;
  receiveConfirmedHttpMessage: (
    matchId: string,
    message: ChatMessageDto,
    clientMessageId?: string,
  ) => void;
  addPendingSend: (matchId: string, item: PendingPrivateMessage) => void;
  removePendingSend: (matchId: string, clientMessageId: string) => void;
  clearAllPendingSends: () => void;
  setConnectedSessions: (matchId: string, count: number | null) => void;
  incrementUnread: (matchId: string) => void;
  clearUnread: (matchId: string) => void;
  resetMatchChat: (matchId: string) => void;
  resetAllChats: () => void;
}

export const useChatStore = create<ChatStoreState>((set) => ({
  matches: {},

  beginInitialLoad: (matchId) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            isLoadingInitial: true,
          },
        },
      };
    });
  },

  completeInitialLoad: (matchId, payload) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      const merged = mergeAndDeduplicateChatMessages(bucket.bufferedLive, payload.messages);
      const maxSeq = Math.max(
        bucket.latestChatSeq,
        payload.latestChatSeq,
        getHighestChatSeq(merged),
      );
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            messages: merged,
            bufferedLive: [],
            hasMoreOlder: payload.hasMore,
            latestChatSeq: maxSeq,
            isInitialLoaded: true,
            isLoadingInitial: false,
          },
        },
      };
    });
  },

  prependOlderHistory: (matchId, payload) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      const merged = mergeAndDeduplicateChatMessages(payload.messages, bucket.messages);
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            messages: merged,
            hasMoreOlder: payload.hasMore,
          },
        },
      };
    });
  },

  beginRecovery: (matchId) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            isRecovering: true,
          },
        },
      };
    });
  },

  completeRecovery: (matchId, payload) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      const merged = mergeAndDeduplicateChatMessages(bucket.messages, [
        ...payload.messages,
        ...bucket.bufferedLive,
      ]);
      const maxSeq = Math.max(
        bucket.latestChatSeq,
        payload.latestChatSeq,
        getHighestChatSeq(merged),
      );
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            messages: merged,
            bufferedLive: [],
            latestChatSeq: maxSeq,
            isRecovering: false,
          },
        },
      };
    });
  },

  receiveWebSocketChat: (matchId, message) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      if (!bucket.isInitialLoaded || bucket.isRecovering) {
        const buffered = mergeAndDeduplicateChatMessages(bucket.bufferedLive, [message]);
        return {
          matches: {
            ...state.matches,
            [matchId]: {
              ...bucket,
              bufferedLive: buffered,
              latestChatSeq: Math.max(bucket.latestChatSeq, message.chatSeq),
            },
          },
        };
      }

      const alreadyPresent = bucket.messages.some((m) => m.id === message.id);
      const merged = alreadyPresent
        ? bucket.messages
        : mergeAndDeduplicateChatMessages(bucket.messages, [message]);
      const nextSeq = Math.max(bucket.latestChatSeq, message.chatSeq);

      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            messages: merged,
            latestChatSeq: nextSeq,
          },
        },
      };
    });
  },

  hideWebSocketChat: (matchId, messageId) => {
    set((state) => {
      const bucket = state.matches[matchId];
      if (!bucket) {
        return state;
      }
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            messages: bucket.messages.filter((m) => m.id !== messageId),
            bufferedLive: bucket.bufferedLive.filter((m) => m.id !== messageId),
          },
        },
      };
    });
  },

  receiveConfirmedHttpMessage: (matchId, message, clientMessageId) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      const merged = mergeAndDeduplicateChatMessages(bucket.messages, [message]);
      const nextPending = clientMessageId
        ? bucket.pendingSends.filter((item) => item.clientMessageId !== clientMessageId)
        : bucket.pendingSends;
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            messages: merged,
            latestChatSeq: Math.max(bucket.latestChatSeq, message.chatSeq),
            pendingSends: nextPending,
          },
        },
      };
    });
  },

  addPendingSend: (matchId, item) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            pendingSends: [...bucket.pendingSends, item],
          },
        },
      };
    });
  },

  removePendingSend: (matchId, clientMessageId) => {
    set((state) => {
      const bucket = state.matches[matchId];
      if (!bucket) {
        return state;
      }
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            pendingSends: bucket.pendingSends.filter((p) => p.clientMessageId !== clientMessageId),
          },
        },
      };
    });
  },

  clearAllPendingSends: () => {
    set((state) => {
      const next: Record<string, MatchChatBucketState> = {};
      for (const [id, bucket] of Object.entries(state.matches)) {
        next[id] = { ...bucket, pendingSends: [] };
      }
      return { matches: next };
    });
  },

  setConnectedSessions: (matchId, count) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            connectedSessions: count,
          },
        },
      };
    });
  },

  incrementUnread: (matchId) => {
    set((state) => {
      const bucket = state.matches[matchId] ?? createEmptyBucket();
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            unreadCount: bucket.unreadCount + 1,
          },
        },
      };
    });
  },

  clearUnread: (matchId) => {
    set((state) => {
      const bucket = state.matches[matchId];
      if (!bucket || bucket.unreadCount === 0) {
        return state;
      }
      return {
        matches: {
          ...state.matches,
          [matchId]: {
            ...bucket,
            unreadCount: 0,
          },
        },
      };
    });
  },

  resetMatchChat: (matchId) => {
    set((state) => {
      const next = { ...state.matches };
      delete next[matchId];
      return { matches: next };
    });
  },

  resetAllChats: () => {
    set({ matches: {} });
  },
}));
