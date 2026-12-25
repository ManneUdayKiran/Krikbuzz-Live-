import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LeaderboardScope, PredictionStatus, SubmitPredictionRequest } from '@krikbuzz/shared';
import { fetchMatchLeaderboard } from '../services/leaderboardApi';
import {
  fetchMyPredictions,
  fetchMyPredictionStats,
  fetchPredictionAvailability,
  submitPrediction,
} from '../services/predictionApi';
import { useAuth } from './useAuth';

export function usePredictionAvailability(matchId: string) {
  return useQuery({
    queryKey: ['predictions', 'available', matchId],
    queryFn: () => fetchPredictionAvailability(matchId),
    staleTime: 3_000,
    enabled: Boolean(matchId),
  });
}

export function useSubmitPrediction(matchId: string, expectedCycle?: number | null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (payload: SubmitPredictionRequest) =>
      submitPrediction(matchId, payload, expectedCycle),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['predictions', 'available', matchId] });
      if (user?.id) {
        void queryClient.invalidateQueries({ queryKey: ['predictions', 'me', user.id, matchId] });
      }
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['predictions', 'available', matchId] });
    },
  });
}

export function useMyPredictions(
  matchId: string,
  options: {
    cycle?: number;
    innings?: number;
    status?: PredictionStatus;
    limit?: number;
  } = {},
) {
  const { user, status: authStatus } = useAuth();
  const userId = user?.id ?? null;

  return useInfiniteQuery({
    queryKey: [
      'predictions',
      'me',
      userId,
      matchId,
      'history',
      options.cycle ?? 'current',
      options.innings ?? 'all',
      options.status ?? 'all',
    ],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      fetchMyPredictions(matchId, {
        ...options,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
    staleTime: 3_000,
    enabled: Boolean(matchId && userId && authStatus === 'authenticated'),
  });
}

export function usePredictionStats(matchId: string, cycle?: number) {
  const { user, status: authStatus } = useAuth();
  const userId = user?.id ?? null;

  return useQuery({
    queryKey: ['predictions', 'me', userId, matchId, 'stats', cycle ?? 'current'],
    queryFn: () => fetchMyPredictionStats(matchId, cycle),
    staleTime: 3_000,
    enabled: Boolean(matchId && userId && authStatus === 'authenticated'),
  });
}

export function useLeaderboard(
  matchId: string,
  options: {
    scope?: LeaderboardScope;
    cycle?: number;
    page?: number;
    limit?: number;
  } = {},
) {
  return useQuery({
    queryKey: [
      'leaderboard',
      matchId,
      options.scope ?? 'current',
      options.cycle ?? 'live',
      options.page ?? 1,
      options.limit ?? 25,
    ],
    queryFn: () => fetchMatchLeaderboard(matchId, options),
    staleTime: 4_000,
    enabled: Boolean(matchId),
  });
}
