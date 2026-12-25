import type { InningsSummaryDto, InningsSummaryListResponse } from '@krikbuzz/shared';
import { apiClient } from './apiClient';

export type SummaryApiResult =
  | { kind: 'ready'; summary: InningsSummaryDto }
  | { kind: 'pending'; matchId: string; cycle: number; innings: number; message: string }
  | { kind: 'empty'; matchId: string; message: string };

export async function getMatchSummaryApi(params: {
  matchId: string;
  cycle?: number;
  innings?: number;
}): Promise<SummaryApiResult> {
  const { data } = await apiClient.get<
    | InningsSummaryDto
    | { matchId: string; cycle: number; innings: number; status: 'PENDING'; message: string }
    | { matchId: string; status: 'NONE_COMPLETED'; message: string }
  >(`/matches/${encodeURIComponent(params.matchId)}/summary`, {
    params: {
      ...(params.cycle !== undefined ? { cycle: params.cycle } : {}),
      ...(params.innings !== undefined ? { innings: params.innings } : {}),
    },
  });

  if ('status' in data && data.status === 'NONE_COMPLETED') {
    return { kind: 'empty', matchId: data.matchId, message: data.message };
  }
  if ('status' in data && data.status === 'PENDING' && !('highlights' in data)) {
    return {
      kind: 'pending',
      matchId: data.matchId,
      cycle: data.cycle,
      innings: data.innings,
      message: data.message,
    };
  }
  return { kind: 'ready', summary: data as InningsSummaryDto };
}

export async function listMatchSummariesApi(params: {
  matchId: string;
  limit?: number;
  offset?: number;
}): Promise<InningsSummaryListResponse> {
  const { data } = await apiClient.get<InningsSummaryListResponse>(
    `/matches/${encodeURIComponent(params.matchId)}/summaries`,
    {
      params: {
        limit: params.limit ?? 10,
        offset: params.offset ?? 0,
      },
    },
  );
  return data;
}
