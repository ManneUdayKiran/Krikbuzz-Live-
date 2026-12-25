import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  getOfflineMatchMetadata,
  getOfflineScorecard,
  saveMatchMetadataOffline,
  saveScorecardOffline,
} from '../pwa/offlineDatabase';
import {
  fetchMatchAnalytics,
  fetchMatchCommentaryHistory,
  fetchMatchInfo,
  fetchMatchOvers,
  fetchMatchScorecard,
  type CommentaryFilterType,
} from '../services/matchApi';

export function useScorecard(matchId: string, cycle?: number) {
  return useQuery({
    queryKey: ['match', matchId, 'scorecard', cycle ?? 'live'],
    queryFn: async () => {
      try {
        const data = await fetchMatchScorecard(matchId, cycle);
        void saveScorecardOffline({
          matchId,
          cycle: data.cycle,
          lastProcessedSeq: data.currentSeq,
          scorecard: data,
        });
        return data;
      } catch (err) {
        const cached = await getOfflineScorecard(matchId, cycle);
        if (cached?.scorecard) {
          return cached.scorecard;
        }
        throw err;
      }
    },
    staleTime: 4_000,
    enabled: Boolean(matchId),
  });
}

export function useMatchOvers(matchId: string, cycle?: number, innings?: number) {
  return useQuery({
    queryKey: ['match', matchId, 'overs', cycle ?? 'live', innings ?? 'live'],
    queryFn: () => fetchMatchOvers(matchId, cycle, innings),
    staleTime: 4_000,
    enabled: Boolean(matchId),
  });
}

export function useMatchAnalytics(matchId: string, cycle?: number) {
  return useQuery({
    queryKey: ['match', matchId, 'analytics', cycle ?? 'live'],
    queryFn: () => fetchMatchAnalytics(matchId, cycle),
    staleTime: 4_000,
    enabled: Boolean(matchId),
  });
}

export function useMatchInfo(matchId: string, cycle?: number) {
  return useQuery({
    queryKey: ['match', matchId, 'info', cycle ?? 'live'],
    queryFn: async () => {
      try {
        const info = await fetchMatchInfo(matchId, cycle);
        if (cycle === undefined) {
          void saveMatchMetadataOffline(matchId, info);
        }
        return info;
      } catch (err) {
        if (cycle === undefined) {
          const cached = await getOfflineMatchMetadata(matchId);
          if (cached?.info) {
            return cached.info;
          }
        }
        throw err;
      }
    },
    staleTime: 15_000,
    enabled: Boolean(matchId),
  });
}

export function useCommentaryHistory(
  matchId: string,
  options: { filter: CommentaryFilterType; cycle?: number; innings?: number },
) {
  return useInfiniteQuery({
    queryKey: [
      'match',
      matchId,
      'history',
      options.filter,
      options.cycle ?? 'all',
      options.innings ?? 'all',
    ],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) =>
      fetchMatchCommentaryHistory(matchId, {
        ...(pageParam !== undefined ? { before: pageParam } : {}),
        limit: 30,
        filter: options.filter,
        ...(options.cycle !== undefined ? { cycle: options.cycle } : {}),
        ...(options.innings !== undefined ? { innings: options.innings } : {}),
      }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextBefore !== null ? lastPage.nextBefore : undefined,
    staleTime: 4_000,
    enabled: Boolean(matchId),
  });
}
