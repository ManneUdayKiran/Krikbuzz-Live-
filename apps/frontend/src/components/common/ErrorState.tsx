import { Alert, AlertTitle, Button, Stack } from '@mui/material';
import { RefreshCw } from 'lucide-react';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: ErrorStateProps) {
  return (
    <Alert
      severity="error"
      variant="outlined"
      sx={{
        borderColor: 'error.main',
        backgroundColor: 'rgba(239, 68, 68, 0.08)',
      }}
      action={
        onRetry ? (
          <Button
            color="inherit"
            size="small"
            startIcon={<RefreshCw size={14} />}
            onClick={onRetry}
          >
            Retry
          </Button>
        ) : undefined
      }
    >
      <Stack spacing={0.5}>
        <AlertTitle sx={{ mb: 0 }}>{title}</AlertTitle>
        <span>{message}</span>
      </Stack>
    </Alert>
  );
}
