import { Box, Stack, Typography } from '@mui/material';
import { Sparkles } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { SuggestedQuestions } from './SuggestedQuestions';

interface AskEmptyStateProps {
  onSelectSuggestion: (question: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function AskEmptyState({
  onSelectSuggestion,
  disabled = false,
  compact = false,
}: AskEmptyStateProps) {
  return (
    <Stack spacing={compact ? 1.5 : 2} sx={{ py: compact ? 1 : 2 }}>
      <Box
        sx={{
          p: compact ? 1.5 : 2,
          borderRadius: '6px',
          backgroundColor: DESIGN_TOKENS.colors.bgDefault,
          border: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.75 }}>
          <Sparkles size={16} color={DESIGN_TOKENS.colors.primaryLight} aria-hidden="true" />
          <Typography variant="subtitle2" color="text.primary" fontWeight={700}>
            Grounded in live match data
          </Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary">
          Ask about batters, bowlers, overs, partnerships, extras, comparisons, or chase math. Every
          answer is computed strictly from stored match deliveries.
        </Typography>
      </Box>

      <SuggestedQuestions onSelect={onSelectSuggestion} disabled={disabled} compact={compact} />
    </Stack>
  );
}
