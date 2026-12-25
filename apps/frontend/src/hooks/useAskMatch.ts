import { useCallback, useEffect, useRef, useState } from 'react';
import type { AskClarificationOption, AskEvidence } from '@krikbuzz/shared';
import { isAxiosError } from 'axios';
import { clearAskConversation, postAskMatchQuestion } from '../services/askApi';
import { useAuthStore } from '../stores/authStore';
import { useMatchStore } from '../stores/matchStore';

export interface AskMessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  evidence?: AskEvidence;
  followUpSuggestions?: string[];
  clarificationOptions?: AskClarificationOption[];
  errorRetryQuestion?: string;
  isRateLimited?: boolean;
}

function parseErrorFeedback(err: unknown): {
  message: string;
  isRateLimited: boolean;
} {
  if (isAxiosError(err)) {
    const status = err.response?.status;
    const apiErr = err.response?.data as
      | { error?: { code?: string; message?: string; details?: { retryAfterSeconds?: number } } }
      | undefined;
    if (status === 429) {
      const retrySec = apiErr?.error?.details?.retryAfterSeconds;
      return {
        message: retrySec
          ? `Rate limit reached. Please wait ${retrySec} seconds before asking again.`
          : (apiErr?.error?.message ?? 'Rate limit exceeded. Please wait before asking again.'),
        isRateLimited: true,
      };
    }
    if (apiErr?.error?.message) {
      return { message: apiErr.error.message, isRateLimited: false };
    }
  }
  return {
    message: 'Unable to reach Ask the Match right now. You can retry your question.',
    isRateLimited: false,
  };
}

export function useAskMatch(matchId: string) {
  const userId = useAuthStore((s) => s.user?.id ?? 'guest');
  const currentCycle = useMatchStore((s) => s.currentCycle);

  const [messages, setMessages] = useState<AskMessageItem[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);

  const activeRequestIdRef = useRef<number>(0);
  const prevCycleRef = useRef<number | null>(currentCycle);
  const prevScopeKeyRef = useRef<string>(`${matchId}:${userId}`);

  // Isolate histories across account switches and match changes
  useEffect(() => {
    const nextScope = `${matchId}:${userId}`;
    if (prevScopeKeyRef.current !== nextScope) {
      prevScopeKeyRef.current = nextScope;
      activeRequestIdRef.current += 1;
      setMessages([]);
      setConversationId(undefined);
      setIsLoading(false);
      setErrorText(null);
      setLastFailedQuestion(null);
    }
  }, [matchId, userId]);

  // Clear stale contextual follow-up token upon match cycle rollover while preserving visible log notice
  useEffect(() => {
    if (
      prevCycleRef.current !== null &&
      currentCycle !== null &&
      prevCycleRef.current !== currentCycle
    ) {
      setConversationId(undefined);
    }
    prevCycleRef.current = currentCycle;
  }, [currentCycle]);

  const submitQuestion = useCallback(
    async (rawQuestion: string) => {
      const trimmed = rawQuestion.trim();
      if (!trimmed || isLoading) {
        return;
      }

      const requestId = activeRequestIdRef.current + 1;
      activeRequestIdRef.current = requestId;

      setErrorText(null);
      setLastFailedQuestion(null);
      setIsLoading(true);

      const userMsg: AskMessageItem = {
        id: `user-${requestId}-${Date.now()}`,
        role: 'user',
        text: trimmed,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);

      try {
        const response = await postAskMatchQuestion({
          matchId,
          question: trimmed,
          conversationId,
          includeEvidence: true,
        });

        // Ignore out-of-order stale response if user cleared or reset context
        if (activeRequestIdRef.current !== requestId) {
          return;
        }

        if (response.conversationId) {
          setConversationId(response.conversationId);
        }

        const assistantMsg: AskMessageItem = {
          id: `assistant-${requestId}-${Date.now()}`,
          role: 'assistant',
          text: response.answer,
          createdAt: response.evidence?.updatedAt ?? new Date().toISOString(),
          evidence: response.evidence,
          followUpSuggestions: response.followUpSuggestions,
          clarificationOptions: response.clarificationOptions,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        if (activeRequestIdRef.current !== requestId) {
          return;
        }
        const parsed = parseErrorFeedback(err);
        setErrorText(parsed.message);
        setLastFailedQuestion(trimmed);
        setMessages((prev) => [
          ...prev,
          {
            id: `assistant-err-${requestId}-${Date.now()}`,
            role: 'assistant',
            text: parsed.message,
            createdAt: new Date().toISOString(),
            errorRetryQuestion: trimmed,
            isRateLimited: parsed.isRateLimited,
          },
        ]);
      } finally {
        if (activeRequestIdRef.current === requestId) {
          setIsLoading(false);
        }
      }
    },
    [conversationId, isLoading, matchId],
  );

  const retryLastFailed = useCallback(() => {
    if (!lastFailedQuestion || isLoading) return;
    void submitQuestion(lastFailedQuestion);
  }, [isLoading, lastFailedQuestion, submitQuestion]);

  const clearConversation = useCallback(async () => {
    activeRequestIdRef.current += 1;
    const oldId = conversationId;
    setMessages([]);
    setConversationId(undefined);
    setErrorText(null);
    setLastFailedQuestion(null);
    setIsLoading(false);
    if (oldId) {
      await clearAskConversation({ matchId, conversationId: oldId }).catch(() => undefined);
    }
  }, [conversationId, matchId]);

  return {
    messages,
    isLoading,
    errorText,
    lastFailedQuestion,
    submitQuestion,
    retryLastFailed,
    clearConversation,
  };
}
