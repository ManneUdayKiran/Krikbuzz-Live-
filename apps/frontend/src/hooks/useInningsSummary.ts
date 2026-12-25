import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getOfflineInningsSummary, saveInningsSummaryOffline } from '../pwa/offlineDatabase';
import { getMatchSummaryApi, listMatchSummariesApi } from '../services/summaryApi';
import { buildInningsSummaryKey, useMatchStore } from '../stores/matchStore';

export function useInningsSummary(params: {
  matchId: string;
  cycle?: number;
  innings?: 1 | 2;
  enabled?: boolean;
}) {
  const { matchId, cycle, innings, enabled = true } = params;
  const upsertSummary = useMatchStore((s) => s.upsertInningsSummary);
  const connectionStatus = useMatchStore((s) => s.connectionStatus);
  const cachedDto = useMatchStore((s) =>
    cycle !== undefined && innings !== undefined
      ? s.summariesByKey[buildInningsSummaryKey(cycle, innings)]
      : undefined,
  );

  const query = useQuery({
    queryKey: ['match-summary', matchId, cycle ?? 'latest', innings ?? 'latest', connectionStatus],
    queryFn: async () => {
      try {
        return await getMatchSummaryApi({ matchId, cycle, innings });
      } catch (err) {
        if (cycle !== undefined && innings !== undefined) {
          const offline = await getOfflineInningsSummary({ matchId, cycle, innings });
          if (offline?.summary) {
            return { kind: 'ready' as const, summary: offline.summary };
          }
        }
        throw err;
      }
    },
    enabled: Boolean(matchId) && enabled,
    staleTime: 15_000,
    refetchInterval: (q) => {
      const data = q.state.data;
      if (data?.kind === 'pending') {
        return 4_000;
      }
      return false;
    },
  });

  useEffect(() => {
    if (query.data?.kind === 'ready') {
      upsertSummary(query.data.summary);
      void saveInningsSummaryOffline(query.data.summary);
    }
  }, [query.data, upsertSummary]);

  return {
    cachedDto,
    query,
  };
}

export function useHistoricalSummaries(matchId: string, limit = 6) {
  return useQuery({
    queryKey: ['match-summaries-history', matchId, limit],
    queryFn: () => listMatchSummariesApi({ matchId, limit, offset: 0 }),
    enabled: Boolean(matchId),
    staleTime: 30_000,
  });
}
