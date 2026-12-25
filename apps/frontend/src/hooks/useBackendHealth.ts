import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchBackendHealth } from '../services/healthService';

export function useBackendHealth() {
  const latencyRef = useRef<number | null>(null);

  const query = useQuery({
    queryKey: ['backend-health'],
    queryFn: async () => {
      const start = performance.now();
      const data = await fetchBackendHealth();
      latencyRef.current = Math.max(1, Math.round(performance.now() - start));
      return data;
    },
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: 30_000,
  });

  return {
    ...query,
    latencyMs: query.isError ? null : latencyRef.current,
  };
}
