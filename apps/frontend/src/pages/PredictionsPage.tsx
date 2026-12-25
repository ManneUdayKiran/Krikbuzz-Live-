import { useParams } from 'react-router-dom';
import { Alert, Button, Grid2, Stack } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { PredictionCard } from '../components/predictions/PredictionCard';
import { PredictionHistory } from '../components/predictions/PredictionHistory';
import { PredictionStats } from '../components/predictions/PredictionStats';
import { useAuth } from '../hooks/useAuth';
import { useMyPredictions, usePredictionStats } from '../hooks/usePredictions';

export function PredictionsPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();
  const { user, status: authStatus } = useAuth();
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user);

  const statsQuery = usePredictionStats(matchId);
  const historyQuery = useMyPredictions(matchId, { limit: 25 });

  const predictions = historyQuery.data?.pages.flatMap((p) => p.predictions) ?? [];

  return (
    <Stack spacing={2.5}>
      <Grid2 container spacing={2.5} alignItems="start">
        <Grid2 size={{ xs: 12, lg: 5 }}>
          <PredictionCard matchId={matchId} />
        </Grid2>
        <Grid2 size={{ xs: 12, lg: 7 }}>
          <Stack spacing={2.5}>
            {isAuthenticated ? (
              <>
                <PredictionStats stats={statsQuery.data} isLoading={statsQuery.isLoading} />
                <PredictionHistory
                  predictions={predictions}
                  isLoading={historyQuery.isLoading}
                  hasMore={Boolean(historyQuery.hasNextPage)}
                  isFetchingMore={historyQuery.isFetchingNextPage}
                  onLoadMore={() => {
                    void historyQuery.fetchNextPage();
                  }}
                />
              </>
            ) : (
              <Alert
                severity="info"
                action={
                  <Button component={RouterLink} to="/login" color="inherit" size="small">
                    Login
                  </Button>
                }
              >
                Sign in to view your personal prediction history, streaks, and leaderboard rank.
              </Alert>
            )}
          </Stack>
        </Grid2>
      </Grid2>
    </Stack>
  );
}
