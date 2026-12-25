import { Box, Typography } from '@mui/material';
import type { PredictionBucket } from '@krikbuzz/shared';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface PredictionBucketOptionProps {
  bucket: PredictionBucket;
  label: string;
  hint: string;
  accentColor: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: (bucket: PredictionBucket) => void;
}

export function PredictionBucketOption({
  bucket,
  label,
  hint,
  accentColor,
  selected,
  disabled = false,
  onSelect,
}: PredictionBucketOptionProps) {
  return (
    <Box
      component="button"
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`${label} runs (${hint})`}
      disabled={disabled}
      onClick={() => onSelect(bucket)}
      sx={{
        flex: 1,
        minWidth: 0,
        minHeight: 48,
        px: 1,
        py: 1,
        borderRadius: '6px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selected ? 'rgba(13, 56, 36, 0.72)' : '#081222',
        border: `1.5px solid ${
          selected ? DESIGN_TOKENS.colors.primaryMain : DESIGN_TOKENS.colors.borderDefault
        }`,
        color: DESIGN_TOKENS.colors.textPrimary,
        opacity: disabled && !selected ? 0.5 : 1,
        transition: 'border-color 160ms ease, background-color 160ms ease, transform 120ms ease',
        '&:hover:not(:disabled)': {
          backgroundColor: selected ? 'rgba(13, 56, 36, 0.85)' : DESIGN_TOKENS.colors.bgElevated,
          borderColor: selected ? DESIGN_TOKENS.colors.primaryMain : accentColor,
        },
        '&:active:not(:disabled)': {
          transform: 'scale(0.98)',
        },
      }}
    >
      <Typography
        component="span"
        sx={{
          fontWeight: 700,
          fontSize: '0.96rem',
          fontVariantNumeric: 'tabular-nums',
          color: DESIGN_TOKENS.colors.textPrimary,
        }}
      >
        {label}
      </Typography>
    </Box>
  );
}
