import { Box, Grid2, LinearProgress, Stack, Typography } from '@mui/material';
import type { PersonalPredictionStatsResponse } from '@krikbuzz/shared';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

interface PredictionStatsProps {
  stats: PersonalPredictionStatsResponse | undefined;
  isLoading?: boolean;
}

export function PredictionStats({ stats, isLoading = false }: PredictionStatsProps) {
  if (isLoading) {
    return (
      <SectionCard title="My Prediction Stats">
        <Typography variant="body2" color="text.secondary">
          Loading personal performance...
        </Typography>
      </SectionCard>
    );
  }

  if (!stats || stats.totalPredictions === 0) {
    return (
      <SectionCard title="My Prediction Stats">
        <EmptyState
          title="No predictions yet"
          description="Make your first prediction to start tracking your performance."
        />
      </SectionCard>
    );
  }

  const accuracyValue = stats.accuracy !== null ? `${stats.accuracy.toFixed(0)}%` : '—';

  const metrics = [
    {
      label: 'Total Points',
      value: String(stats.totalPoints),
      color: DESIGN_TOKENS.colors.primaryLight,
    },
    {
      label: 'Rank',
      value: stats.rank !== null ? `#${stats.rank}` : '—',
      color: DESIGN_TOKENS.colors.secondaryMain,
    },
    { label: 'Accuracy', value: accuracyValue, color: DESIGN_TOKENS.colors.textPrimary },
    {
      label: 'Streak / Best',
      value: `${stats.currentStreak} / ${stats.bestStreak}`,
      color: DESIGN_TOKENS.colors.warning,
    },
  ];

  return (
    <SectionCard
      title="My Prediction Stats"
      subtitle={stats.cycle ? `Match Cycle #${stats.cycle}` : undefined}
    >
      <Stack spacing={2}>
        <Grid2 container spacing={1.5}>
          {metrics.map((m) => (
            <Grid2 key={m.label} size={{ xs: 6, sm: 3 }}>
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: '6px',
                  backgroundColor: DESIGN_TOKENS.colors.bgElevated,
                  border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  {m.label}
                </Typography>
                <Typography
                  variant="h6"
                  fontWeight={800}
                  sx={{ fontVariantNumeric: 'tabular-nums', color: m.color }}
                >
                  {m.value}
                </Typography>
              </Box>
            </Grid2>
          ))}
        </Grid2>

        {stats.accuracy !== null && (
          <Box>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
              <Typography variant="caption" color="text.secondary">
                Exact prediction accuracy ({stats.correctPredictions}/{stats.scoredPredictions}{' '}
                scored)
              </Typography>
              <Typography
                variant="caption"
                fontWeight={700}
                sx={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {stats.accuracy.toFixed(1)}%
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={Math.max(0, Math.min(100, stats.accuracy))}
              sx={{
                height: 8,
                borderRadius: 99,
                backgroundColor: DESIGN_TOKENS.colors.bgDefault,
              }}
            />
          </Box>
        )}

        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
          <Typography variant="caption" color="text.secondary">
            Exact (+10): <strong>{stats.correctPredictions}</strong>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Close (+3): <strong>{stats.adjacentPredictions}</strong>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Missed (0): <strong>{stats.incorrectPredictions}</strong>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Pending: <strong>{stats.pendingPredictions}</strong>
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Voided: <strong>{stats.voidPredictions}</strong>
          </Typography>
        </Stack>
      </Stack>
    </SectionCard>
  );
}
