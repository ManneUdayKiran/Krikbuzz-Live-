import { Box, Stack, Typography } from '@mui/material';
import { Award, Flame, Shield, Sparkles, Zap } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface SummaryHighlightProps {
  index: number;
  text: string;
}

function getHighlightIcon(index: number, text: string) {
  const lower = text.toLowerCase();
  if (lower.includes('wicket') || lower.includes('bowled') || lower.includes('honors')) {
    return { Icon: Shield, color: DESIGN_TOKENS.colors.secondaryMain };
  }
  if (lower.includes('over') || lower.includes('powerplay')) {
    return { Icon: Zap, color: DESIGN_TOKENS.colors.boundarySix };
  }
  if (lower.includes('chase') || lower.includes('won') || lower.includes('target')) {
    return { Icon: Award, color: DESIGN_TOKENS.colors.primaryLight };
  }
  if (index === 0) {
    return { Icon: Flame, color: DESIGN_TOKENS.colors.primaryLight };
  }
  return { Icon: Sparkles, color: DESIGN_TOKENS.colors.secondaryMain };
}

export function SummaryHighlight({ index, text }: SummaryHighlightProps) {
  const { Icon, color } = getHighlightIcon(index, text);

  return (
    <Box
      sx={{
        p: 1.25,
        borderRadius: '6px',
        backgroundColor: DESIGN_TOKENS.colors.bgDefault,
        border: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <Box
          aria-hidden="true"
          sx={{
            mt: 0.2,
            width: 24,
            height: 24,
            borderRadius: '5px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: `${color}1A`,
            color,
            flexShrink: 0,
          }}
        >
          <Icon size={14} />
        </Box>
        <Typography
          variant="body2"
          sx={{
            color: DESIGN_TOKENS.colors.textPrimary,
            lineHeight: 1.45,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {text}
        </Typography>
      </Stack>
    </Box>
  );
}
