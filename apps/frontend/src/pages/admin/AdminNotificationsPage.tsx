import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Grid2, Stack, Typography } from '@mui/material';
import { Bell, CheckCircle2, RefreshCw, ShieldAlert, Smartphone } from 'lucide-react';
import { AdminKpiCard } from '../../components/admin/AdminKpiCard';
import { AdminStatusChip } from '../../components/admin/AdminStatusChip';
import { useDocumentVisible } from '../../hooks/useDocumentVisible';
import { fetchAdminPushMetrics } from '../../services/adminApi';

export function AdminNotificationsPage() {
  const isVisible = useDocumentVisible();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'push-metrics'],
    queryFn: fetchAdminPushMetrics,
    refetchInterval: isVisible ? 10000 : false,
  });

  const configured = Boolean(data?.configured);

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
      >
        <Box>
          <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
            Web Push Notification Monitoring
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            Operational counts for browser PushManager subscriptions and background wicket delivery
            status (VAPID keys and private endpoints remain hidden).
          </Typography>
        </Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<RefreshCw size={15} />}
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          Refresh
        </Button>
      </Stack>

      {isError && (
        <Alert severity="error">
          {error instanceof Error ? error.message : 'Unable to fetch push notification metrics.'}
        </Alert>
      )}

      {data && (
        <Alert
          severity={configured && data.enabled ? 'success' : 'warning'}
          action={
            <AdminStatusChip
              status={!configured ? 'NOT CONFIGURED' : data.enabled ? 'ENABLED' : 'DISABLED'}
            />
          }
        >
          {!configured
            ? 'Web Push VAPID configuration is not configured on the backend server. Subscriptions and wicket deliveries will stay inactive until configured.'
            : data.enabled
              ? 'VAPID Web Push delivery is active for wicket alerts.'
              : 'Web Push feature flag is currently disabled.'}
        </Alert>
      )}

      <Grid2 container spacing={2}>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Active Subscriptions"
            value={data?.activeSubscriptions ?? 0}
            subtitle={`${data?.totalSubscriptions ?? 0} total registered`}
            icon={<Smartphone size={16} />}
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Deliveries Sent"
            value={data?.sentDeliveries ?? 0}
            subtitle="Factual wicket alerts delivered"
            icon={<CheckCircle2 size={16} />}
            accentColor="#22C55E"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Failed / Expired"
            value={`${data?.failedDeliveries ?? 0} / ${data?.expiredSubscriptions ?? 0}`}
            subtitle="Stale or failed delivery attempts"
            icon={<ShieldAlert size={16} />}
            accentColor="#EF4444"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Total Deliveries"
            value={(data?.sentDeliveries ?? 0) + (data?.failedDeliveries ?? 0)}
            subtitle="Processed wicket push alerts"
            icon={<Bell size={16} />}
            accentColor="#38BDF8"
            loading={isLoading}
          />
        </Grid2>
      </Grid2>
    </Stack>
  );
}
