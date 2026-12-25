import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatReplySummary } from '@krikbuzz/shared';
import axios from 'axios';
import { useAuth } from './useAuth';
import { fetchChatHistory, postChatMessage } from '../services/chatApi';
import { useChatStore } from '../stores/chatStore';
import { useMatchStore } from '../stores/matchStore';

export type ChatSubmitFeedback =
  | {
      type: 'blocked';
      message: string;
    }
  | {
      type: 'rate_limit';
      message: string;
      retryAfterSeconds: number;
    }
  | {
      type: 'unavailable' | 'auth' | 'error';
      message: string;
    }
  | null;

interface ApiErrorShape {
  error?: {
    code?: string;
    message?: string;
    retryAfterSeconds?: number;
  };
}

function generateClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useChatController(matchId: string) {
  const { user, status: authStatus } = useAuth();
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user);
  const connectionStatus = useMatchStore((s) => s.connectionStatus);

  const bucket = useChatStore((s) => s.matches[matchId]);
  const beginInitialLoad = useChatStore((s) => s.beginInitialLoad);
  const completeInitialLoad = useChatStore((s) => s.completeInitialLoad);
  const prependOlderHistory = useChatStore((s) => s.prependOlderHistory);
  const beginRecovery = useChatStore((s) => s.beginRecovery);
  const completeRecovery = useChatStore((s) => s.completeRecovery);
  const receiveConfirmedHttpMessage = useChatStore((s) => s.receiveConfirmedHttpMessage);
  const addPendingSend = useChatStore((s) => s.addPendingSend);
  const removePendingSend = useChatStore((s) => s.removePendingSend);
  const clearAllPendingSends = useChatStore((s) => s.clearAllPendingSends);

  const [draft, setDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<ChatReplySummary | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [feedback, setFeedback] = useState<ChatSubmitFeedback>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const prevConnectionRef = useRef(connectionStatus);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  const initialStartedRef = useRef<string | null>(null);

  // Clear private draft, reply state, and error notices when user logs out or switches accounts.
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (prevUserIdRef.current !== nextUserId) {
      setDraft('');
      setReplyTarget(null);
      setFeedback(null);
      clearAllPendingSends();
      prevUserIdRef.current = nextUserId;
    }
  }, [user?.id, clearAllPendingSends]);

  // Live 1-second rate-limit countdown timer when feedback.type === 'rate_limit'.
  useEffect(() => {
    if (!feedback || feedback.type !== 'rate_limit' || feedback.retryAfterSeconds <= 0) {
      return;
    }
    const timer = setTimeout(() => {
      const nextSeconds = feedback.retryAfterSeconds - 1;
      if (nextSeconds <= 0) {
        setFeedback(null);
      } else {
        setFeedback({
          type: 'rate_limit',
          retryAfterSeconds: nextSeconds,
          message: `You're sending messages too quickly. Try again in ${nextSeconds} second${nextSeconds === 1 ? '' : 's'}.`,
        });
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const loadInitialHistory = useCallback(async () => {
    beginInitialLoad(matchId);
    setHistoryError(null);
    try {
      const history = await fetchChatHistory(matchId, { limit: 50 });
      completeInitialLoad(matchId, history);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to load chat history');
    }
  }, [matchId, beginInitialLoad, completeInitialLoad]);

  // Fetch initial chat history once per match activation (buffering concurrent WS arrivals).
  useEffect(() => {
    if (
      bucket?.isInitialLoaded ||
      bucket?.isLoadingInitial ||
      initialStartedRef.current === matchId
    ) {
      return;
    }
    initialStartedRef.current = matchId;
    void loadInitialHistory();
  }, [matchId, bucket?.isInitialLoaded, bucket?.isLoadingInitial, loadInitialHistory]);

  // Recover missed chat messages using independent `latestChatSeq` when WebSocket reconnects.
  useEffect(() => {
    const prev = prevConnectionRef.current;
    prevConnectionRef.current = connectionStatus;

    const wasDisconnected =
      prev === 'RECONNECTING' || prev === 'OFFLINE' || prev === 'ERROR' || prev === 'CLOSED';
    if (wasDisconnected && connectionStatus === 'CONNECTED' && bucket?.isInitialLoaded) {
      void (async () => {
        beginRecovery(matchId);
        try {
          let cursor = useChatStore.getState().matches[matchId]?.latestChatSeq ?? 0;
          let latestSeq = cursor;
          const collected = [];
          let pages = 0;

          while (pages < 5) {
            const page = await fetchChatHistory(matchId, { since: cursor, limit: 100 });
            collected.push(...page.messages);
            latestSeq = Math.max(latestSeq, page.latestChatSeq);
            if (!page.hasMore || page.messages.length === 0) {
              break;
            }
            const tail = page.messages[page.messages.length - 1];
            if (!tail || tail.chatSeq <= cursor) {
              break;
            }
            cursor = tail.chatSeq;
            pages += 1;
          }

          completeRecovery(matchId, { messages: collected, latestChatSeq: latestSeq });
        } catch {
          completeRecovery(matchId, {
            messages: [],
            latestChatSeq: useChatStore.getState().matches[matchId]?.latestChatSeq ?? 0,
          });
        }
      })();
    }
  }, [connectionStatus, matchId, bucket?.isInitialLoaded, beginRecovery, completeRecovery]);

  const loadOlderMessages = useCallback(async () => {
    const msgs = useChatStore.getState().matches[matchId]?.messages ?? [];
    const earliestSeq = msgs[0]?.chatSeq;
    if (!earliestSeq || isLoadingOlder) {
      return;
    }

    setIsLoadingOlder(true);
    try {
      const page = await fetchChatHistory(matchId, { before: earliestSeq, limit: 30 });
      prependOlderHistory(matchId, page);
    } finally {
      setIsLoadingOlder(false);
    }
  }, [matchId, isLoadingOlder, prependOlderHistory]);

  const submitMessage = useCallback(async (): Promise<boolean> => {
    const trimmed = draft.trim();
    const isOffline =
      connectionStatus === 'OFFLINE' ||
      connectionStatus === 'ERROR' ||
      connectionStatus === 'CLOSED';
    if (!trimmed || isSending || !isAuthenticated || isOffline) {
      return false;
    }

    const clientMessageId = generateClientMessageId();
    setIsSending(true);
    setFeedback(null);
    addPendingSend(matchId, {
      clientMessageId,
      text: trimmed,
      createdAt: new Date().toISOString(),
    });

    try {
      const res = await postChatMessage(matchId, {
        text: trimmed,
        ...(replyTarget ? { replyToId: replyTarget.id } : {}),
        clientMessageId,
      });

      receiveConfirmedHttpMessage(matchId, res.message, clientMessageId);
      setDraft('');
      setReplyTarget(null);
      return true;
    } catch (err) {
      removePendingSend(matchId, clientMessageId);

      if (axios.isAxiosError<ApiErrorShape>(err)) {
        const status = err.response?.status;
        const bodyErr = err.response?.data?.error;
        if (status === 422) {
          setFeedback({
            type: 'blocked',
            message: bodyErr?.message ?? 'Your message violates the chat guidelines.',
          });
          return false;
        }
        if (status === 429) {
          const retrySec = Math.max(1, Number(bodyErr?.retryAfterSeconds) || 5);
          setFeedback({
            type: 'rate_limit',
            retryAfterSeconds: retrySec,
            message: `You're sending messages too quickly. Try again in ${retrySec} second${retrySec === 1 ? '' : 's'}.`,
          });
          return false;
        }
        if (status === 503) {
          setFeedback({
            type: 'unavailable',
            message:
              bodyErr?.message ?? 'Chat moderation is temporarily unavailable. Please try again.',
          });
          return false;
        }
        if (status === 401) {
          setFeedback({
            type: 'auth',
            message: 'Please sign in again to send chat messages.',
          });
          return false;
        }
        setFeedback({
          type: 'error',
          message: bodyErr?.message ?? 'Unable to send message right now.',
        });
        return false;
      }

      setFeedback({
        type: 'error',
        message: 'Unable to send message right now. Your draft has been preserved.',
      });
      return false;
    } finally {
      setIsSending(false);
    }
  }, [
    draft,
    isSending,
    isAuthenticated,
    connectionStatus,
    matchId,
    replyTarget,
    addPendingSend,
    receiveConfirmedHttpMessage,
    removePendingSend,
  ]);

  return {
    messages: bucket?.messages ?? [],
    hasMoreOlder: bucket?.hasMoreOlder ?? false,
    isInitialLoaded: bucket?.isInitialLoaded ?? false,
    isLoadingInitial: bucket?.isLoadingInitial ?? false,
    isRecovering: bucket?.isRecovering ?? false,
    connectedSessions: bucket?.connectedSessions ?? null,
    pendingSends: bucket?.pendingSends ?? [],
    unreadCount: bucket?.unreadCount ?? 0,
    draft,
    setDraft,
    replyTarget,
    setReplyTarget,
    isSending,
    isLoadingOlder,
    feedback,
    clearFeedback: () => setFeedback(null),
    historyError,
    retryInitialLoad: loadInitialHistory,
    loadOlderMessages,
    submitMessage,
    isAuthenticated,
    currentUserId: user?.id ?? null,
    connectionStatus,
  };
}
