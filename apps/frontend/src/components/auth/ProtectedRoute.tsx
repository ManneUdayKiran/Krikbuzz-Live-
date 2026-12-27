import type { ReactNode } from 'react';
import { Link as RouterLink, Navigate, useLocation } from 'react-router-dom';
import { Alert, AlertTitle, Button, Card, CardContent, Stack } from '@mui/material';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { LoadingState } from '../common/LoadingState';

interface ProtectedRouteProps {
  children: ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const location = useLocation();
  const { user, status, initError, retryInitialize } = useAuth();

  if (status === 'initializing') {
    return <LoadingState message="Verifying authentication session..." />;
  }

  if (status === 'error') {
    return (
      <Card sx={{ maxWidth: 520, mx: 'auto', mt: 2 }}>
        <CardContent sx={{ p: 3 }}>
          <Stack spacing={2}>
            <Alert severity="warning">
              <AlertTitle>Connection interrupted</AlertTitle>
              {initError || 'Unable to verify your session right now.'}
            </Alert>
            <Stack direction="row" spacing={1.5}>
              <Button
                variant="contained"
                startIcon={<RefreshCw size={15} />}
                onClick={() => void retryInitialize()}
              >
                Retry Session Check
              </Button>
              <Button component={RouterLink} to="/" variant="outlined" color="secondary">
                Match Centre
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (status !== 'authenticated' || !user) {
    const requestedPath = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from: requestedPath }} />;
  }

  return <>{children}</>;
}
