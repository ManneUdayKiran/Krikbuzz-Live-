import { useState } from 'react';
import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import type { PredictionRecordView } from '@krikbuzz/shared';
import { DESIGN_TOKENS } from '../../theme/tokens';
import {
  formatPredictionBucketLabel,
  formatPredictionStatusLabel,
  formatVoidReason,
} from '../../utils/predictionFormatters';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

export type PredictionHistoryFilter =
  'all' | 'correct' | 'close' | 'incorrect' | 'pending' | 'void';

const HISTORY_FILTERS: Array<{ key: PredictionHistoryFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'correct', label: 'Correct (+10)' },
  { key: 'close', label: 'Close (+3)' },
  { key: 'incorrect', label: 'Incorrect' },
  { key: 'pending', label: 'Pending' },
  { key: 'void', label: 'Voided' },
];

function matchesHistoryFilter(p: PredictionRecordView, filter: PredictionHistoryFilter): boolean {
  switch (filter) {
    case 'correct':
      return p.status === 'scored' && p.points === 10;
    case 'close':
      return p.status === 'scored' && p.points === 3;
    case 'incorrect':
      return p.status === 'scored' && p.points === 0;
    case 'pending':
      return p.status === 'submitted' || p.status === 'locked';
    case 'void':
      return p.status === 'void';
    case 'all':
    default:
      return true;
  }
}

interface PredictionHistoryProps {
  predictions: PredictionRecordView[];
  isLoading?: boolean;
  hasMore?: boolean;
  isFetchingMore?: boolean;
  onLoadMore?: () => void;
}

export function PredictionHistory({
  predictions,
  isLoading = false,
  hasMore = false,
  isFetchingMore = false,
  onLoadMore,
}: PredictionHistoryProps) {
  const [filter, setFilter] = useState<PredictionHistoryFilter>('all');
  const filtered = predictions.filter((p) => matchesHistoryFilter(p, filter));

  return (
    <SectionCard title="My Prediction History">
      <Stack spacing={1.5}>
        <Stack
          direction="row"
          spacing={0.75}
          flexWrap="wrap"
          useFlexGap
          role="group"
          aria-label="Prediction history filters"
        >
          {HISTORY_FILTERS.map((f) => (
            <Chip
              key={f.key}
              size="small"
              clickable
              label={f.label}
              aria-pressed={filter === f.key}
              color={filter === f.key ? 'primary' : 'default'}
              onClick={() => setFilter(f.key)}
            />
          ))}
        </Stack>

        {isLoading ? (
          <Typography variant="body2" color="text.secondary">
            Loading prediction history...
          </Typography>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No matching predictions"
            description="Submit over predictions during live play to build your history."
          />
        ) : (
          <Stack spacing={1}>
            {filtered.map((item) => {
              const pointsText =
                item.status === 'scored' && item.points !== null
                  ? `+${item.points} pts`
                  : formatPredictionStatusLabel(item.status);
              const badgeColor =
                item.status === 'scored'
                  ? item.points === 10
                    ? DESIGN_TOKENS.colors.success
                    : item.points === 3
                      ? DESIGN_TOKENS.colors.warning
                      : DESIGN_TOKENS.colors.textMuted
                  : item.status === 'locked'
                    ? DESIGN_TOKENS.colors.warning
                    : item.status === 'void'
                      ? DESIGN_TOKENS.colors.secondaryMain
                      : DESIGN_TOKENS.colors.primaryMain;

              return (
                <Box
                  key={item.id}
                  sx={{
                    p: 1.5,
                    borderRadius: '6px',
                    backgroundColor: DESIGN_TOKENS.colors.bgElevated,
                    border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                    <Typography variant="subtitle2" fontWeight={700}>
                      Cycle #{item.cycle} · Inn {item.innings} · Over {item.over}
                    </Typography>
                    <Chip
                      size="small"
                      label={pointsText}
                      sx={{
                        height: 22,
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        backgroundColor: `${badgeColor}22`,
                        color: badgeColor,
                      }}
                    />
                  </Stack>

                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
                    Predicted:{' '}
                    <strong style={{ color: DESIGN_TOKENS.colors.textPrimary }}>
                      {formatPredictionBucketLabel(item.bucket)}
                    </strong>
                    {item.actualRuns !== null && item.actualBucket
                      ? ` · Actual: ${item.actualRuns} runs (${item.actualBucket})`
                      : item.status === 'void'
                        ? ` · ${formatVoidReason(item.voidReason)}`
                        : ''}
                  </Typography>
                </Box>
              );
            })}

            {hasMore && onLoadMore && (
              <Button
                size="small"
                variant="outlined"
                color="secondary"
                disabled={isFetchingMore}
                onClick={onLoadMore}
              >
                {isFetchingMore ? 'Loading more...' : 'Load Earlier Predictions'}
              </Button>
            )}
          </Stack>
        )}
      </Stack>
    </SectionCard>
  );
}
