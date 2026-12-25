import { useParams } from 'react-router-dom';
import { Grid2, Stack } from '@mui/material';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { ExtrasBreakdown } from '../components/analytics/ExtrasBreakdown';
import { ManhattanChart } from '../components/analytics/ManhattanChart';
import { ScoringDistribution } from '../components/analytics/ScoringDistribution';
import { WormChart } from '../components/analytics/WormChart';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { TableCardSkeleton } from '../components/common/LoadingSkeleton';
import { useMatchAnalytics } from '../hooks/useMatchQueries';
import { useMatchStore } from '../stores/matchStore';

export function AnalyticsPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();
  const currentCycle = useMatchStore((s) => s.currentCycle);
  const currentInnings = useMatchStore((s) => s.currentInnings);

  const analyticsQuery = useMatchAnalytics(matchId, currentCycle ?? undefined);

  if (analyticsQuery.isError) {
    return (
      <ErrorState
        title="Could not load match analytics"
        message={
          analyticsQuery.error instanceof Error
            ? analyticsQuery.error.message
            : 'Unable to load analytics data.'
        }
        onRetry={() => {
          void analyticsQuery.refetch();
        }}
      />
    );
  }

  if (analyticsQuery.isLoading) {
    return (
      <Stack spacing={2}>
        <TableCardSkeleton rows={6} />
        <TableCardSkeleton rows={6} />
      </Stack>
    );
  }

  const inningsList = analyticsQuery.data?.innings ?? [];
  if (inningsList.length === 0) {
    return (
      <EmptyState
        title="No analytics data available"
        description="Charts and scoring distributions will populate as deliveries are simulated."
      />
    );
  }

  const activeInningsAnalytics =
    inningsList.find((i) => i.inningsNumber === (currentInnings ?? 1)) ?? inningsList[0] ?? null;

  return (
    <Stack spacing={2.5}>
      <Grid2 container spacing={2.5}>
        <Grid2 size={{ xs: 12, lg: 6 }}>
          <ManhattanChart innings={inningsList} />
        </Grid2>
        <Grid2 size={{ xs: 12, lg: 6 }}>
          <WormChart innings={inningsList} />
        </Grid2>
      </Grid2>

      <Grid2 container spacing={2.5}>
        <Grid2 size={{ xs: 12, md: 6 }}>
          <ScoringDistribution innings={activeInningsAnalytics} />
        </Grid2>
        <Grid2 size={{ xs: 12, md: 6 }}>
          {activeInningsAnalytics && <ExtrasBreakdown extras={activeInningsAnalytics.extras} />}
        </Grid2>
      </Grid2>
    </Stack>
  );
}
