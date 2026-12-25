import type { ReactNode } from 'react';
import { Link as RouterLink, Navigate, useLocation } from 'react-router-dom';
import { Alert, AlertTitle, Button, Card, CardContent, Stack } from '@mui/material';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { LoadingState } from '../common/LoadingState';

interface AdminRouteProps {
  children: ReactNode;
}

export function AdminRoute({ children }: AdminRouteProps) {
  const location = useLocation();
  const { user, status } = useAuth();

  if (status === 'initializing') {
    return <LoadingState message="Verifying administrator permissions..." />;
  }

  if (status !== 'authenticated' || !user) {
    const requestedPath = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from: requestedPath }} />;
  }

  if (user.role !== 'admin') {
    return (
      <Card sx={{ maxWidth: 520, mx: 'auto', mt: 2 }}>
        <CardContent sx={{ p: 3 }}>
          <Stack spacing={2}>
            <Alert severity="error" icon={<ShieldAlert size={20} />}>
              <AlertTitle>Access denied</AlertTitle>
              Administrator permissions are required to view this area.
            </Alert>
            <Button component={RouterLink} to="/" variant="outlined" color="secondary">
              Back to match centre
            </Button>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
