import { Alert, Box, Button, Chip, Stack, Typography } from '@mui/material';
import { RefreshCw, WifiOff } from 'lucide-react';
import type { ClientSocketLifecycleState } from '../../services/matchWebSocket';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface ConnectionIndicatorProps {
  status: ClientSocketLifecycleState;
  isRecovering: boolean;
  isStale?: boolean;
  onRetry?: () => void;
}

export function ConnectionIndicator({
  status,
  isRecovering,
  isStale = false,
  onRetry,
}: ConnectionIndicatorProps) {
  let label = 'ERROR';
  let color: string = DESIGN_TOKENS.colors.error;
  let bg = 'rgba(239, 68, 68, 0.14)';

  if (isRecovering) {
    label = 'SYNCING';
    color = DESIGN_TOKENS.colors.secondaryMain;
    bg = 'rgba(56, 189, 248, 0.14)';
  } else if (status === 'CONNECTED' && isStale) {
    label = 'DELAYED';
    color = DESIGN_TOKENS.colors.warning;
    bg = 'rgba(245, 158, 11, 0.14)';
  } else if (status === 'CONNECTED') {
    label = 'LIVE';
    color = DESIGN_TOKENS.colors.primaryMain;
    bg = 'rgba(34, 197, 94, 0.14)';
  } else if (status === 'CONNECTING') {
    label = 'CONNECTING';
    color = DESIGN_TOKENS.colors.secondaryMain;
    bg = 'rgba(56, 189, 248, 0.14)';
  } else if (status === 'RECONNECTING') {
    label = 'RECONNECTING';
    color = DESIGN_TOKENS.colors.warning;
    bg = 'rgba(245, 158, 11, 0.14)';
  } else if (status === 'OFFLINE') {
    label = 'OFFLINE';
    color = DESIGN_TOKENS.colors.textSecondary;
    bg = 'rgba(148, 163, 184, 0.14)';
  }

  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <Chip
        size="small"
        label={
          <Stack direction="row" spacing={0.75} alignItems="center">
            <Box
              component="span"
              sx={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                backgroundColor: color,
                display: 'inline-block',
              }}
            />
            <Typography component="span" sx={{ fontSize: '0.72rem', fontWeight: 700, color }}>
              {label}
            </Typography>
          </Stack>
        }
        sx={{
          backgroundColor: bg,
          border: `1px solid ${color}40`,
          height: 26,
        }}
      />
      {(status === 'ERROR' || status === 'CLOSED') && onRetry && (
        <Button
          size="small"
          variant="text"
          color="secondary"
          onClick={onRetry}
          startIcon={<RefreshCw size={13} />}
          sx={{ minHeight: 28, px: 1, fontSize: '0.75rem' }}
        >
          Retry
        </Button>
      )}
    </Stack>
  );
}

interface ReconnectionBannerProps {
  status: ClientSocketLifecycleState;
  isRecovering: boolean;
  isStale: boolean;
  lastUpdatedAt: string | null;
  error: string | null;
  onRetry: () => void;
}

export function ReconnectionBanner({
  status,
  isRecovering,
  isStale,
  lastUpdatedAt,
  error,
  onRetry,
}: ReconnectionBannerProps) {
  if (status === 'CONNECTED' && !isRecovering && !isStale) {
    return null;
  }

  const formattedTime = lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleTimeString() : null;

  if (status === 'OFFLINE') {
    return (
      <Alert
        severity="warning"
        icon={<WifiOff size={18} />}
        action={
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        }
      >
        Offline mode — displaying last confirmed scoreboard
        {formattedTime ? ` (updated ${formattedTime})` : ''}.
      </Alert>
    );
  }

  if (status === 'ERROR' || status === 'CLOSED') {
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={onRetry}>
            Reconnect
          </Button>
        }
      >
        {error ?? 'Live WebSocket connection interrupted.'}
        {formattedTime ? ` Last score received at ${formattedTime}.` : ''}
      </Alert>
    );
  }

  if (status === 'RECONNECTING' || isRecovering) {
    return (
      <Alert severity="info">
        {isRecovering
          ? 'Syncing missed deliveries from server...'
          : 'Reconnecting live match stream while preserving current score...'}
      </Alert>
    );
  }

  if (isStale && status === 'CONNECTED') {
    return (
      <Alert severity="warning">
        Live feed connected, but no delivery updates arrived recently
        {formattedTime ? ` (last update ${formattedTime})` : ''}.
      </Alert>
    );
  }

  return null;
}
