import { Alert, Box, Chip, Stack, Typography } from '@mui/material';
import type { PredictionRecordView } from '@krikbuzz/shared';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { formatPredictionBucketLabel, formatVoidReason } from '../../utils/predictionFormatters';

interface PredictionResultProps {
  prediction: PredictionRecordView;
}

export function PredictionResult({ prediction }: PredictionResultProps) {
  if (prediction.status === 'void') {
    return (
      <Alert severity="info" role="status" sx={{ borderRadius: '6px' }}>
        <Typography variant="subtitle2" fontWeight={700}>
          Prediction voided · Over {prediction.over}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {formatVoidReason(prediction.voidReason)} Your accuracy is unaffected.
        </Typography>
      </Alert>
    );
  }

  if (prediction.status !== 'scored' || prediction.points === null) {
    return null;
  }

  const isCorrect = prediction.points === 10;
  const isAdjacent = prediction.points === 3;

  const heading = isCorrect
    ? 'Perfect prediction!'
    : isAdjacent
      ? 'Close call!'
      : 'Better luck next over.';

  const accent = isCorrect
    ? DESIGN_TOKENS.colors.success
    : isAdjacent
      ? DESIGN_TOKENS.colors.warning
      : DESIGN_TOKENS.colors.textMuted;

  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        p: 1.5,
        borderRadius: '6px',
        backgroundColor: `${accent}18`,
        border: `1px solid ${accent}66`,
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Typography variant="subtitle2" fontWeight={700} sx={{ color: accent }}>
          {heading} · Over {prediction.over}
        </Typography>
        <Chip
          size="small"
          label={`+${prediction.points} pts`}
          sx={{
            height: 22,
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
            backgroundColor: accent,
            color: isCorrect || isAdjacent ? '#07111F' : '#F8FAFC',
          }}
        />
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.4 }}>
        You predicted {formatPredictionBucketLabel(prediction.bucket)}.
        {prediction.actualRuns !== null ? ` Actual over total: ${prediction.actualRuns} runs.` : ''}
      </Typography>
    </Box>
  );
}
