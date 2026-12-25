import { Box, Stack, Typography } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface OnlinePresenceProps {
  connectedSessions: number | null;
  isConnected: boolean;
}

export function OnlinePresence({ connectedSessions, isConnected }: OnlinePresenceProps) {
  const showCount = connectedSessions !== null && connectedSessions >= 0;

  return (
    <Stack direction="row" alignItems="center" spacing={0.75} aria-label="Connected chat sessions">
      <Box
        component="span"
        sx={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          backgroundColor:
            isConnected && showCount
              ? DESIGN_TOKENS.colors.primaryMain
              : DESIGN_TOKENS.colors.textMuted,
          boxShadow:
            isConnected && showCount ? `0 0 8px ${DESIGN_TOKENS.colors.primaryMain}` : 'none',
          flexShrink: 0,
        }}
      />
      <Typography
        variant="caption"
        sx={{
          fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          color:
            isConnected && showCount
              ? DESIGN_TOKENS.colors.textSecondary
              : DESIGN_TOKENS.colors.textMuted,
        }}
      >
        {showCount ? `${connectedSessions} connected` : 'Presence unavailable'}
      </Typography>
    </Stack>
  );
}
