import type {
  PersonalPredictionStatsResponse,
  PredictionAvailabilityResponse,
  PredictionStatus,
  SubmitPredictionRequest,
  SubmitPredictionResponse,
  UserPredictionHistoryResponse,
} from '@krikbuzz/shared';
import { apiClient } from './apiClient';

export async function fetchPredictionAvailability(
  matchId: string,
): Promise<PredictionAvailabilityResponse> {
  const response = await apiClient.get<PredictionAvailabilityResponse>(
    `/matches/${encodeURIComponent(matchId)}/predictions/available`,
  );
  return response.data;
}

export async function submitPrediction(
  matchId: string,
  payload: SubmitPredictionRequest,
  expectedCycle?: number | null,
): Promise<SubmitPredictionResponse> {
  const headers: Record<string, string> = {};
  if (expectedCycle !== undefined && expectedCycle !== null) {
    headers['x-match-cycle'] = String(expectedCycle);
  }
  const response = await apiClient.post<SubmitPredictionResponse>(
    `/matches/${encodeURIComponent(matchId)}/predictions`,
    payload,
    { headers },
  );
  return response.data;
}

export async function fetchMyPredictions(
  matchId: string,
  options: {
    cycle?: number;
    innings?: number;
    status?: PredictionStatus;
    limit?: number;
    cursor?: string;
  } = {},
): Promise<UserPredictionHistoryResponse> {
  const params: Record<string, string | number> = {
    limit: options.limit ?? 25,
  };
  if (options.cycle !== undefined) params['cycle'] = options.cycle;
  if (options.innings !== undefined) params['innings'] = options.innings;
  if (options.status !== undefined) params['status'] = options.status;
  if (options.cursor !== undefined) params['cursor'] = options.cursor;

  const response = await apiClient.get<UserPredictionHistoryResponse>(
    `/matches/${encodeURIComponent(matchId)}/predictions/me`,
    { params },
  );
  return response.data;
}

export async function fetchMyPredictionStats(
  matchId: string,
  cycle?: number,
): Promise<PersonalPredictionStatsResponse> {
  const response = await apiClient.get<PersonalPredictionStatsResponse>(
    `/matches/${encodeURIComponent(matchId)}/predictions/me/stats`,
    { params: cycle !== undefined ? { cycle } : undefined },
  );
  return response.data;
}
