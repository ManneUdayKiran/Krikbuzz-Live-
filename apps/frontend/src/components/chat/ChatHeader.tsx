import { IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { HelpCircle, Maximize2, MessageSquare } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import type { ClientSocketLifecycleState } from '../../services/matchWebSocket';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { OnlinePresence } from './OnlinePresence';

interface ChatHeaderProps {
  matchId: string;
  connectedSessions: number | null;
  connectionStatus: ClientSocketLifecycleState;
  compact?: boolean;
  onOpenGuidelines: () => void;
}

export function ChatHeader({
  matchId,
  connectedSessions,
  connectionStatus,
  compact = false,
  onOpenGuidelines,
}: ChatHeaderProps) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      justifyContent="space-between"
      spacing={1}
      sx={{
        px: 2.25,
        py: 1.4,
        borderBottom: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1} minWidth={0}>
        <MessageSquare size={18} color={DESIGN_TOKENS.colors.textPrimary} aria-hidden="true" />
        <Typography
          variant="h6"
          component="h2"
          noWrap
          sx={{ fontSize: '1.08rem', fontWeight: 800, color: DESIGN_TOKENS.colors.textPrimary }}
        >
          Fan chat
        </Typography>
      </Stack>

      <Stack direction="row" alignItems="center" spacing={0.5}>
        <OnlinePresence
          connectedSessions={connectedSessions}
          isConnected={connectionStatus === 'CONNECTED'}
        />

        <Tooltip title="Chat guidelines">
          <IconButton
            size="small"
            onClick={onOpenGuidelines}
            aria-label="Open fan chat guidelines"
            sx={{ color: DESIGN_TOKENS.colors.textMuted, p: 0.45 }}
          >
            <HelpCircle size={15} aria-hidden="true" />
          </IconButton>
        </Tooltip>

        {compact ? (
          <Tooltip title="Expand full chat">
            <IconButton
              component={RouterLink}
              to={`/match/${encodeURIComponent(matchId)}/chat`}
              size="small"
              aria-label="Expand full fan chat"
              sx={{ color: DESIGN_TOKENS.colors.textMuted, p: 0.45 }}
            >
              <Maximize2 size={14} aria-hidden="true" />
            </IconButton>
          </Tooltip>
        ) : null}
      </Stack>
    </Stack>
  );
}
