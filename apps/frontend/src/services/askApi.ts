import type { AskQuestionRequest, AskQuestionResponse } from '@krikbuzz/shared';
import { apiClient } from './apiClient';

export async function postAskMatchQuestion(params: {
  matchId: string;
  question: string;
  conversationId?: string;
  includeEvidence?: boolean;
}): Promise<AskQuestionResponse> {
  const payload: AskQuestionRequest = {
    question: params.question,
    ...(params.conversationId ? { conversationId: params.conversationId } : {}),
  };

  const { data } = await apiClient.post<AskQuestionResponse>(
    `/matches/${encodeURIComponent(params.matchId)}/ask`,
    payload,
    {
      params: params.includeEvidence ? { includeEvidence: true } : undefined,
    },
  );
  return data;
}

export async function clearAskConversation(params: {
  matchId: string;
  conversationId: string;
}): Promise<void> {
  await apiClient.delete(
    `/matches/${encodeURIComponent(params.matchId)}/ask/context/${encodeURIComponent(params.conversationId)}`,
  );
}
