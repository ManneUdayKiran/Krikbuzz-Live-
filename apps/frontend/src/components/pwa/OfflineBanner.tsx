import { Alert, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import { RefreshCw, WifiOff } from 'lucide-react';
import { formatSavedTimestamp } from '../../pwa/offlineDatabase';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface OfflineBannerProps {
  savedAt: string | null;
  cycle?: number | null;
  seq?: number | null;
  onRetry?: () => void;
}

export function OfflineBanner({ savedAt, cycle, seq, onRetry }: OfflineBannerProps) {
  const formatted = formatSavedTimestamp(savedAt);

  return (
    <Alert
      severity="warning"
      icon={<WifiOff size={18} />}
      role="status"
      aria-live="polite"
      action={
        onRetry ? (
          <Button
            size="small"
            color="inherit"
            startIcon={<RefreshCw size={14} />}
            onClick={onRetry}
          >
            Retry
          </Button>
        ) : undefined
      }
      sx={{
        borderRadius: '6px',
        backgroundColor: 'rgba(245, 158, 11, 0.1)',
        border: `1px solid ${DESIGN_TOKENS.colors.warning}55`,
        color: DESIGN_TOKENS.colors.textPrimary,
      }}
    >
      <Stack spacing={0.25}>
        <Typography variant="body2" fontWeight={700}>
          Offline • Showing the last saved scorecard
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {formatted ? `Saved ${formatted.date} at ${formatted.time}` : 'Cached local snapshot'}
          {cycle ? ` · Cycle #${cycle}` : ''}
          {seq && seq > 0 ? ` · Seq #${seq}` : ''}
          {' · Predictions, fan chat, login, and live AI Q&A require internet connectivity.'}
        </Typography>
      </Stack>
    </Alert>
  );
}

export function OfflineEmptyState({ onRetry }: { onRetry?: () => void }) {
  return (
    <Card
      elevation={0}
      sx={{
        borderRadius: '8px',
        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
        border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
      }}
    >
      <CardContent sx={{ p: 3, textAlign: 'center' }}>
        <Stack spacing={1.5} alignItems="center" maxWidth={420} mx="auto">
          <WifiOff size={28} color={DESIGN_TOKENS.colors.warning} />
          <Typography variant="h6" fontWeight={700}>
            You&apos;re offline and no scorecard has been saved yet.
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Open any live match or scorecard at least once while connected so Krikbuzz Live can save
            it locally for offline viewing.
          </Typography>
          {onRetry && (
            <Button
              variant="contained"
              color="primary"
              startIcon={<RefreshCw size={16} />}
              onClick={onRetry}
            >
              Retry connection
            </Button>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
