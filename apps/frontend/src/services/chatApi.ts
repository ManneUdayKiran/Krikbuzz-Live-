import type {
  ChatHistoryResponse,
  SendChatMessageRequest,
  SendChatMessageResponse,
} from '@krikbuzz/shared';
import { apiClient } from './apiClient';

export async function fetchChatHistory(
  matchId: string,
  params: {
    before?: number;
    since?: number;
    limit?: number;
  } = {},
): Promise<ChatHistoryResponse> {
  const response = await apiClient.get<ChatHistoryResponse>(
    `/matches/${encodeURIComponent(matchId)}/chat`,
    {
      params: {
        ...(params.before !== undefined ? { before: params.before } : {}),
        ...(params.since !== undefined ? { since: params.since } : {}),
        ...(params.limit !== undefined ? { limit: params.limit } : {}),
      },
    },
  );
  return response.data;
}

export async function postChatMessage(
  matchId: string,
  payload: SendChatMessageRequest,
): Promise<SendChatMessageResponse> {
  const response = await apiClient.post<SendChatMessageResponse>(
    `/matches/${encodeURIComponent(matchId)}/chat`,
    payload,
  );
  return response.data;
}
