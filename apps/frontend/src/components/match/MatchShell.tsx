import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link as RouterLink, Outlet, useParams } from 'react-router-dom';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { useAuth } from '../../hooks/useAuth';
import { useBackendHealth } from '../../hooks/useBackendHealth';
import { useCommentaryRecovery } from '../../hooks/useCommentaryRecovery';
import { useMatchSocket } from '../../hooks/useMatchSocket';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useMatchStore } from '../../stores/matchStore';
import { ErrorState } from '../common/ErrorState';
import { ScoreboardSkeleton } from '../common/LoadingSkeleton';
import { ReconnectionBanner } from '../connection/ConnectionIndicator';
import { InstallAppButton } from '../pwa/InstallAppButton';
import { OfflineBanner, OfflineEmptyState } from '../pwa/OfflineBanner';
import { UpdateAvailable } from '../pwa/UpdateAvailable';
import { MatchTabs } from './MatchTabs';

interface MatchShellProps {
  defaultMatchId?: string;
  children?: ReactNode;
}

export function MatchShell({ defaultMatchId = DEMO_MATCH_ID, children }: MatchShellProps) {
  const { matchId: routeMatchId } = useParams();
  const matchId = routeMatchId || defaultMatchId;

  const queryClient = useQueryClient();
  const {
    data: healthData,
    isError: healthError,
    error: healthErrObj,
    refetch: refetchHealth,
  } = useBackendHealth();

  const { connectionStatus, isRecovering, error, retryConnection } = useMatchSocket(matchId);
  useCommentaryRecovery(matchId);

  const storeMatchId = useMatchStore((s) => s.matchId);
  const currentCycle = useMatchStore((s) => s.currentCycle);
  const currentInnings = useMatchStore((s) => s.currentInnings);
  const currentOverNumber = useMatchStore((s) => s.currentOverNumber);
  const leaderboardRevision = useMatchStore((s) => s.leaderboardRevision);
  const lastUpdatedAt = useMatchStore((s) => s.lastUpdatedAt);
  const lastProcessedSeq = useMatchStore((s) => s.lastProcessedSeq);
  const isOfflineSnapshot = useMatchStore((s) => s.isOfflineSnapshot);
  const offlineSavedAt = useMatchStore((s) => s.offlineSavedAt);
  const isOnline = useOnlineStatus();
  const { user } = useAuth();
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);

  const [isStale, setIsStale] = useState(false);

  // Immediately clear private prediction/stats caches on logout or account switch.
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (prevUserIdRef.current !== nextUserId) {
      queryClient.removeQueries({ queryKey: ['predictions', 'me'] });
      prevUserIdRef.current = nextUserId;
    }
  }, [queryClient, user?.id]);

  // Reconcile availability and personal prediction state on over/cycle changes & WS reconnect.
  useEffect(() => {
    if (!storeMatchId) {
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['predictions', 'available', storeMatchId] });
    if (user?.id) {
      void queryClient.invalidateQueries({
        queryKey: ['predictions', 'me', user.id, storeMatchId],
      });
    }
  }, [queryClient, storeMatchId, currentCycle, currentInnings, currentOverNumber, user?.id]);

  // Reconcile leaderboard & personal scoring results when leaderboard_updated arrives or WS reconnects.
  useEffect(() => {
    if (!storeMatchId) {
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['leaderboard', storeMatchId] });
    if (user?.id) {
      void queryClient.invalidateQueries({
        queryKey: ['predictions', 'me', user.id, storeMatchId],
      });
    }
  }, [queryClient, storeMatchId, leaderboardRevision, connectionStatus, user?.id]);

  // Detect stale stream when connected without new deliveries for > 12 seconds
  useEffect(() => {
    const check = () => {
      if (!lastUpdatedAt || connectionStatus !== 'CONNECTED') {
        setIsStale(false);
        return;
      }
      const age = Date.now() - Date.parse(lastUpdatedAt);
      setIsStale(Number.isFinite(age) && age > 12_000);
    };
    check();
    const id = setInterval(check, 4000);
    return () => clearInterval(id);
  }, [lastUpdatedAt, connectionStatus]);

  // Invalidate TanStack Query aggregates cleanly on cycle/innings rollover or wicket change
  useEffect(() => {
    if (!storeMatchId) {
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['match', storeMatchId] });
  }, [queryClient, storeMatchId, currentCycle, currentInnings]);

  const isMatchMissingError =
    error !== null && /not found|404|invalid match/i.test(error) && storeMatchId !== matchId;

  if (isMatchMissingError) {
    return (
      <Stack spacing={2}>
        <ErrorState
          title="Match not found"
          message={error ?? `Match "${matchId}" could not be found.`}
          onRetry={() => {
            void retryConnection();
          }}
        />
        <Button component={RouterLink} to={`/match/${DEMO_MATCH_ID}`} variant="contained">
          Return to Live Match
        </Button>
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      <MatchTabs matchId={matchId} />

      {(!isOnline || isOfflineSnapshot) && storeMatchId && (
        <OfflineBanner
          savedAt={offlineSavedAt ?? lastUpdatedAt}
          cycle={currentCycle}
          seq={lastProcessedSeq}
          onRetry={() => {
            void refetchHealth();
            void retryConnection();
          }}
        />
      )}

      {isOnline && healthError && !storeMatchId && !isOfflineSnapshot && (
        <ErrorState
          title="Backend unavailable"
          message={
            healthErrObj instanceof Error
              ? `Could not reach backend server: ${healthErrObj.message}`
              : 'Could not reach backend server.'
          }
          onRetry={() => {
            void refetchHealth();
            void retryConnection();
          }}
        />
      )}

      {isOnline &&
        healthData?.status === 'ok' &&
        error &&
        !storeMatchId &&
        lastProcessedSeq === 0 && (
          <Alert
            severity="error"
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  void retryConnection();
                }}
              >
                Retry
              </Button>
            }
          >
            {error}
          </Alert>
        )}

      {isOnline && (
        <ReconnectionBanner
          status={connectionStatus}
          isRecovering={isRecovering}
          isStale={isStale}
          lastUpdatedAt={lastUpdatedAt}
          error={error}
          onRetry={() => {
            void retryConnection();
          }}
        />
      )}

      {!storeMatchId ? (
        !isOnline ? (
          <OfflineEmptyState
            onRetry={() => {
              void refetchHealth();
              void retryConnection();
            }}
          />
        ) : !error && !healthError ? (
          <>
            <Typography variant="h5" component="h1" sx={{ fontWeight: 700, mb: 1 }}>
              Krikbuzz Live Match Centre
            </Typography>
            <ScoreboardSkeleton />
          </>
        ) : (
          <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
            Krikbuzz Live Match Centre
          </Typography>
        )
      ) : (
        (children ?? <Outlet />)
      )}

      <BoxBannerMobileInstall />
      <UpdateAvailable />
    </Stack>
  );
}

function BoxBannerMobileInstall() {
  return <InstallAppButton variant="banner" />;
}
