import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { Download, Smartphone, X } from 'lucide-react';
import { usePwaInstall } from '../../pwa/installManager';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface InstallAppButtonProps {
  variant?: 'header' | 'menu-item' | 'banner' | 'settings';
  onActionComplete?: () => void;
}

export function InstallAppButton({ variant = 'header', onActionComplete }: InstallAppButtonProps) {
  const {
    isInstalled,
    isIos,
    dismissed,
    canPromptAutomatically,
    needsManualIosSteps,
    promptInstall,
    dismissPrompt,
  } = usePwaInstall();

  const [helpOpen, setHelpOpen] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <Alert severity="success" sx={{ py: 0.5 }}>
          Krikbuzz Live is running in installed app mode.
        </Alert>
      );
    }
    return null;
  }

  const handleInstallClick = async () => {
    if (canPromptAutomatically) {
      await promptInstall();
      onActionComplete?.();
      return;
    }
    setHelpOpen(true);
  };

  const manualDialog = (
    <Dialog open={helpOpen} onClose={() => setHelpOpen(false)} maxWidth="xs" fullWidth>
      <DialogTitle>Install Krikbuzz Live</DialogTitle>
      <DialogContent>
        <Stack spacing={1.25} sx={{ pt: 0.5 }}>
          {needsManualIosSteps || isIos ? (
            <>
              <Typography variant="body2" color="text.secondary">
                To install on iPhone or iPad Safari:
              </Typography>
              <Typography variant="body2">
                1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
              </Typography>
              <Typography variant="body2">
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </Typography>
              <Typography variant="body2">
                3. Tap <strong>Add</strong> to launch Krikbuzz Live as a standalone app.
              </Typography>
            </>
          ) : (
            <Typography variant="body2" color="text.secondary">
              Use your browser&apos;s menu (Chrome/Edge address bar install icon or browser{' '}
              <strong>&ldquo;Install Krikbuzz Live&rdquo;</strong> menu option) to add Krikbuzz Live
              to your home screen or desktop.
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setHelpOpen(false)} variant="contained" size="small">
          Got it
        </Button>
      </DialogActions>
    </Dialog>
  );

  if (variant === 'banner') {
    if (dismissed || (!canPromptAutomatically && !needsManualIosSteps)) {
      return null;
    }
    return (
      <>
        <Paper
          elevation={0}
          sx={{
            p: 1.5,
            borderRadius: '6px',
            backgroundColor: DESIGN_TOKENS.colors.bgElevated,
            border: `1px solid ${DESIGN_TOKENS.colors.primaryMain}44`,
          }}
        >
          <Stack direction="row" spacing={1.25} alignItems="center" justifyContent="space-between">
            <Stack direction="row" spacing={1.25} alignItems="center" minWidth={0}>
              <Smartphone size={18} color={DESIGN_TOKENS.colors.primaryLight} />
              <Box minWidth={0}>
                <Typography variant="subtitle2" fontWeight={700} noWrap>
                  Install Krikbuzz Live
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block">
                  Fast home-screen launch &amp; offline scorecard access
                </Typography>
              </Box>
            </Stack>
            <Stack direction="row" spacing={0.5} alignItems="center">
              <Button
                size="small"
                variant="contained"
                color="primary"
                onClick={() => void handleInstallClick()}
              >
                Install
              </Button>
              <IconButton
                size="small"
                aria-label="Dismiss install prompt"
                onClick={dismissPrompt}
                sx={{ color: 'text.secondary' }}
              >
                <X size={16} />
              </IconButton>
            </Stack>
          </Stack>
        </Paper>
        {manualDialog}
      </>
    );
  }

  if (variant === 'menu-item') {
    return (
      <>
        <MenuItem onClick={() => void handleInstallClick()}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Download size={16} />
            <span>Install Krikbuzz Live</span>
          </Stack>
        </MenuItem>
        {manualDialog}
      </>
    );
  }

  if (variant === 'settings') {
    return (
      <>
        <Button
          variant="outlined"
          color="primary"
          size="small"
          startIcon={<Download size={16} />}
          onClick={() => void handleInstallClick()}
        >
          Install Krikbuzz Live App
        </Button>
        {manualDialog}
      </>
    );
  }

  // Header icon/compact action
  return (
    <>
      <Tooltip title="Install Krikbuzz Live">
        <IconButton
          size="small"
          onClick={() => void handleInstallClick()}
          aria-label="Install Krikbuzz Live application"
          sx={{
            color: canPromptAutomatically
              ? DESIGN_TOKENS.colors.primaryLight
              : DESIGN_TOKENS.colors.textSecondary,
            border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
            borderRadius: '6px',
            width: 34,
            height: 34,
          }}
        >
          <Download size={16} />
        </IconButton>
      </Tooltip>
      {manualDialog}
    </>
  );
}
