import { useState } from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import type { MatchAnalyticsInnings } from '../../services/matchApi';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

interface ScoringDistributionProps {
  innings: MatchAnalyticsInnings | null;
}

const CATEGORY_COLORS: Record<string, string> = {
  dots: DESIGN_TOKENS.colors.dotBall,
  singles: DESIGN_TOKENS.colors.primaryMain,
  doubles: DESIGN_TOKENS.colors.primaryLight,
  triples: DESIGN_TOKENS.colors.secondaryMain,
  fours: DESIGN_TOKENS.colors.boundaryFour,
  sixes: DESIGN_TOKENS.colors.boundarySix,
  extras: DESIGN_TOKENS.colors.warning,
};

export function ScoringDistribution({ innings }: ScoringDistributionProps) {
  const [metric, setMetric] = useState<'balls' | 'runs'>('balls');

  if (!innings || innings.legalBalls === 0) {
    return (
      <SectionCard title="Scoring Distribution">
        <EmptyState
          title="No scoring distribution yet"
          description="Delivery outcome and run breakdown will appear once play starts."
        />
      </SectionCard>
    );
  }

  const maxValue = Math.max(
    1,
    ...innings.scoringDistribution.map((d) => (metric === 'balls' ? d.balls : d.runs)),
  );

  return (
    <SectionCard
      title={`Scoring Distribution · ${innings.teamShortName}`}
      subtitle={
        metric === 'balls'
          ? 'Count of delivery outcomes across the entire innings'
          : 'Total runs contributed by each category'
      }
      action={
        <Stack direction="row" spacing={0.75}>
          <Chip
            size="small"
            clickable
            label="Deliveries"
            aria-pressed={metric === 'balls'}
            color={metric === 'balls' ? 'primary' : 'default'}
            onClick={() => setMetric('balls')}
          />
          <Chip
            size="small"
            clickable
            label="Runs"
            aria-pressed={metric === 'runs'}
            color={metric === 'runs' ? 'primary' : 'default'}
            onClick={() => setMetric('runs')}
          />
        </Stack>
      }
    >
      <Stack spacing={1.25}>
        {innings.scoringDistribution.map((item) => {
          const val = metric === 'balls' ? item.balls : item.runs;
          const pct = (val / maxValue) * 100;
          const color = CATEGORY_COLORS[item.key] ?? DESIGN_TOKENS.colors.secondaryMain;

          return (
            <Box key={item.key}>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                sx={{ mb: 0.35 }}
              >
                <Typography variant="caption" fontWeight={600} color="text.primary">
                  {item.label}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}
                >
                  <strong style={{ color: DESIGN_TOKENS.colors.textPrimary }}>{val}</strong>{' '}
                  {metric === 'balls' ? `(${item.runs} runs)` : `(${item.balls} balls)`}
                </Typography>
              </Stack>
              <Box
                sx={{
                  height: 8,
                  borderRadius: '999px',
                  backgroundColor: DESIGN_TOKENS.colors.bgDefault,
                  overflow: 'hidden',
                }}
              >
                <Box
                  sx={{
                    width: `${pct}%`,
                    height: '100%',
                    borderRadius: '999px',
                    backgroundColor: color,
                    transition: 'width 200ms ease',
                  }}
                />
              </Box>
            </Box>
          );
        })}
      </Stack>
    </SectionCard>
  );
}
