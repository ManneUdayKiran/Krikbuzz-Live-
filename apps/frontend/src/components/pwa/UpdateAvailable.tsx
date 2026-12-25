import { Alert, Button, Snackbar, Stack } from '@mui/material';
import {
  applyPendingServiceWorkerUpdate,
  useServiceWorkerStore,
} from '../../pwa/registerServiceWorker';

export function UpdateAvailable() {
  const needRefresh = useServiceWorkerStore((s) => s.needRefresh);
  const setState = useServiceWorkerStore((s) => s.setState);

  if (!needRefresh) {
    return null;
  }

  return (
    <Snackbar
      open={needRefresh}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      sx={{ mb: { xs: 8, md: 2 } }}
    >
      <Alert
        severity="info"
        variant="filled"
        action={
          <Stack direction="row" spacing={1}>
            <Button size="small" color="inherit" onClick={() => setState({ needRefresh: false })}>
              Later
            </Button>
            <Button
              size="small"
              variant="contained"
              color="primary"
              onClick={() => void applyPendingServiceWorkerUpdate()}
            >
              Update now
            </Button>
          </Stack>
        }
      >
        An update is available.
      </Alert>
    </Snackbar>
  );
}
