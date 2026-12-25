import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import { Bell, BellOff, BellRing, Send } from 'lucide-react';
import { useWicketNotifications, type NotificationFlowState } from '../../pwa/notificationManager';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface NotificationSettingsProps {
  matchId: string;
  isOffline?: boolean;
}

function stateBadge(state: NotificationFlowState): {
  label: string;
  color: 'success' | 'warning' | 'error' | 'default' | 'info';
} {
  switch (state) {
    case 'SUBSCRIBED':
      return { label: 'Enabled', color: 'success' };
    case 'REQUESTING':
      return { label: 'Enabling...', color: 'info' };
    case 'DENIED':
      return { label: 'Blocked', color: 'error' };
    case 'UNAVAILABLE':
      return { label: 'Server Unconfigured', color: 'warning' };
    case 'UNSUPPORTED':
      return { label: 'Unsupported', color: 'default' };
    case 'ERROR':
      return { label: 'Error', color: 'error' };
    case 'DISABLED':
      return { label: 'Disabled', color: 'default' };
    default:
      return { label: 'Off', color: 'default' };
  }
}

export function NotificationSettings({ matchId, isOffline = false }: NotificationSettingsProps) {
  const {
    flowState,
    support,
    isAuthenticated,
    subscriptions,
    errorMessage,
    isSendingTest,
    testFeedback,
    enableNotifications,
    disableNotifications,
    sendTestAlert,
  } = useWicketNotifications(matchId);

  const badge = stateBadge(flowState);
  const canSubscribe =
    !isOffline &&
    support.supported &&
    flowState !== 'UNAVAILABLE' &&
    flowState !== 'DENIED' &&
    flowState !== 'REQUESTING';

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center">
          {flowState === 'SUBSCRIBED' ? (
            <BellRing size={18} color={DESIGN_TOKENS.colors.primaryLight} />
          ) : flowState === 'DENIED' || flowState === 'DISABLED' ? (
            <BellOff size={18} color={DESIGN_TOKENS.colors.textSecondary} />
          ) : (
            <Bell size={18} color={DESIGN_TOKENS.colors.textSecondary} />
          )}
          <Box>
            <Typography variant="subtitle2" fontWeight={700}>
              Wicket Push Alerts
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Instant alerts when a wicket falls, even when Krikbuzz Live is in the background.
            </Typography>
          </Box>
        </Stack>
        <Chip size="small" label={badge.label} color={badge.color} />
      </Stack>

      {errorMessage && (
        <Alert
          severity={flowState === 'DENIED' || flowState === 'ERROR' ? 'warning' : 'info'}
          sx={{ py: 0.5 }}
        >
          {errorMessage}
        </Alert>
      )}

      {flowState === 'DENIED' && (
        <Typography variant="caption" color="text.secondary">
          Permission was blocked. Open your browser&apos;s site lock/permissions settings and allow
          Notifications for this site to turn wicket alerts back on.
        </Typography>
      )}

      {!isAuthenticated && support.supported && flowState !== 'UNAVAILABLE' && (
        <Alert
          severity="info"
          action={
            <Button component={RouterLink} to="/login" size="small" color="inherit">
              Sign in
            </Button>
          }
          sx={{ py: 0.5 }}
        >
          Sign in to link wicket alerts to your devices.
        </Alert>
      )}

      {testFeedback && (
        <Alert severity="info" sx={{ py: 0.5 }}>
          {testFeedback}
        </Alert>
      )}

      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        {flowState === 'SUBSCRIBED' ? (
          <>
            <Button
              size="small"
              variant="outlined"
              color="secondary"
              disabled={isOffline || isSendingTest}
              startIcon={isSendingTest ? <CircularProgress size={14} /> : <Send size={14} />}
              onClick={() => void sendTestAlert()}
            >
              Send test alert
            </Button>
            <Button
              size="small"
              variant="outlined"
              color="error"
              disabled={isOffline}
              startIcon={<BellOff size={14} />}
              onClick={() => void disableNotifications()}
            >
              Disable wicket alerts
            </Button>
          </>
        ) : (
          <Button
            size="small"
            variant="contained"
            color="primary"
            disabled={!canSubscribe || !isAuthenticated}
            startIcon={
              flowState === 'REQUESTING' ? <CircularProgress size={14} /> : <Bell size={14} />
            }
            onClick={() => void enableNotifications()}
          >
            {flowState === 'REQUESTING' ? 'Enabling...' : 'Enable wicket alerts'}
          </Button>
        )}
      </Stack>

      {subscriptions.length > 0 && (
        <Typography variant="caption" color="text.secondary">
          Active registered devices: {subscriptions.filter((s) => s.enabled).length}
        </Typography>
      )}
    </Stack>
  );
}
