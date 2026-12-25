import { Box, Button, IconButton, Snackbar, Stack, Typography } from '@mui/material';
import { BellRing, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useServiceWorkerStore } from '../../pwa/registerServiceWorker';
import { DESIGN_TOKENS } from '../../theme/tokens';

export function InAppPushToast() {
  const navigate = useNavigate();
  const notification = useServiceWorkerStore((s) => s.latestPushNotification);
  const dismiss = useServiceWorkerStore((s) => s.dismissPushNotification);

  if (!notification) {
    return null;
  }

  return (
    <Snackbar
      open
      key={notification.id}
      autoHideDuration={8000}
      onClose={(_event, reason) => {
        if (reason === 'clickaway') return;
        dismiss();
      }}
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      sx={{ mt: { xs: 7, md: 8 }, zIndex: DESIGN_TOKENS.zIndex.header + 50 }}
    >
      <Box
        role="status"
        aria-live="polite"
        sx={{
          maxWidth: 380,
          width: '100%',
          p: 1.5,
          borderRadius: '8px',
          backgroundColor: '#0E1F35',
          border: `1.5px solid ${DESIGN_TOKENS.colors.primaryMain}`,
          boxShadow: '0 12px 32px rgba(2, 8, 20, 0.55)',
          color: DESIGN_TOKENS.colors.textPrimary,
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="flex-start">
          <Box
            aria-hidden="true"
            sx={{
              width: 34,
              height: 34,
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(34, 197, 94, 0.16)',
              color: DESIGN_TOKENS.colors.primaryLight,
              flexShrink: 0,
              mt: 0.2,
            }}
          >
            <BellRing size={18} />
          </Box>

          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="subtitle2" fontWeight={800} sx={{ lineHeight: 1.25 }}>
              {notification.title}
            </Typography>
            {notification.body && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.35, lineHeight: 1.35 }}
              >
                {notification.body}
              </Typography>
            )}
            <Stack direction="row" spacing={1} sx={{ mt: 0.85 }}>
              <Button
                size="small"
                variant="text"
                color="primary"
                onClick={() => {
                  dismiss();
                  navigate(notification.url);
                }}
                sx={{ px: 0, py: 0.25, minHeight: 'auto', fontSize: '0.78rem' }}
              >
                View match
              </Button>
            </Stack>
          </Box>

          <IconButton
            size="small"
            aria-label="Dismiss notification"
            onClick={dismiss}
            sx={{ color: DESIGN_TOKENS.colors.textSecondary, p: 0.25 }}
          >
            <X size={16} />
          </IconButton>
        </Stack>
      </Box>
    </Snackbar>
  );
}
