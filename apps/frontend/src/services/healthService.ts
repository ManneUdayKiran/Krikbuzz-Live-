import type { HealthResponse } from '@krikbuzz/shared';
import { apiClient } from './apiClient';

export async function fetchBackendHealth(): Promise<HealthResponse> {
  const response = await apiClient.get<HealthResponse>('/health');
  return response.data;
}
