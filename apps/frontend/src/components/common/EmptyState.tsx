import type { ReactNode } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { Inbox } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, description, icon, actionLabel, onAction }: EmptyStateProps) {
  return (
    <Box
      sx={{
        py: 3,
        px: 2,
        textAlign: 'center',
        borderRadius: `${DESIGN_TOKENS.radii.cardCompact}px`,
        backgroundColor: DESIGN_TOKENS.colors.bgDefault,
        border: `1px dashed ${DESIGN_TOKENS.colors.borderDefault}`,
      }}
    >
      <Stack spacing={1} alignItems="center">
        <Box sx={{ color: DESIGN_TOKENS.colors.textMuted }}>
          {icon ?? <Inbox size={22} aria-hidden="true" />}
        </Box>
        <Typography variant="subtitle2" fontWeight={600} color="text.primary">
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420 }}>
          {description}
        </Typography>
        {actionLabel && onAction && (
          <Button
            size="small"
            variant="outlined"
            color="secondary"
            onClick={onAction}
            sx={{ mt: 0.5 }}
          >
            {actionLabel}
          </Button>
        )}
      </Stack>
    </Box>
  );
}
