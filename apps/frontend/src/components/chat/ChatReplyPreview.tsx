import { Box, IconButton, Stack, Typography } from '@mui/material';
import type { ChatReplySummary } from '@krikbuzz/shared';
import { X } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface ChatReplyPreviewProps {
  replyTo: ChatReplySummary;
  onCancel?: () => void;
  compact?: boolean;
}

export function ChatReplyPreview({ replyTo, onCancel, compact = false }: ChatReplyPreviewProps) {
  return (
    <Box
      sx={{
        px: 1.25,
        py: compact ? 0.5 : 0.75,
        borderLeft: `3px solid ${DESIGN_TOKENS.colors.secondaryMain}`,
        borderRadius: 1,
        backgroundColor: DESIGN_TOKENS.colors.bgElevated,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1,
      }}
    >
      <Stack spacing={0.15} minWidth={0} flex={1}>
        <Typography
          variant="caption"
          fontWeight={700}
          color={DESIGN_TOKENS.colors.secondaryMain}
          noWrap
        >
          Replying to {replyTo.name}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            display: 'block',
          }}
        >
          {replyTo.text}
        </Typography>
      </Stack>

      {onCancel ? (
        <IconButton
          size="small"
          onClick={onCancel}
          aria-label="Cancel reply"
          sx={{ color: DESIGN_TOKENS.colors.textSecondary, flexShrink: 0 }}
        >
          <X size={15} aria-hidden="true" />
        </IconButton>
      ) : null}
    </Box>
  );
}
