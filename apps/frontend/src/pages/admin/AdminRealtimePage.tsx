import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Grid2,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { Activity, RefreshCw, Server, ShieldAlert, Wifi } from 'lucide-react';
import { AdminKpiCard } from '../../components/admin/AdminKpiCard';
import { AdminStatusChip } from '../../components/admin/AdminStatusChip';
import { useDocumentVisible } from '../../hooks/useDocumentVisible';
import { fetchAdminRealtimeMetrics } from '../../services/adminApi';

export function AdminRealtimePage() {
  const isVisible = useDocumentVisible();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'realtime-metrics'],
    queryFn: fetchAdminRealtimeMetrics,
    refetchInterval: isVisible ? 4000 : false,
  });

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
            Real-Time WebSocket & Instance Monitoring
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            Live Redis-aggregated WebSocket metrics across scaled backend nodes (`backend-a`,
            `backend-b`), replay streams, and Pub/Sub health.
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
          {error instanceof Error ? error.message : 'Unable to fetch realtime metrics.'}
        </Alert>
      )}

      {data && (
        <Alert severity={data.redisConnected ? 'success' : 'warning'}>
          Aggregation Mode: <strong>{data.aggregationMode}</strong> • Served by{' '}
          <strong>{data.instanceId}</strong> • Active Backend Instances:{' '}
          <strong>{data.activeInstanceCount}</strong>
        </Alert>
      )}

      <Grid2 container spacing={2}>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Active Connections"
            value={data?.totalActiveConnections ?? 0}
            subtitle={`${data?.totalSuccessfulConnections ?? 0} total sessions`}
            icon={<Wifi size={16} />}
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Live Broadcasts"
            value={data?.liveDeliveryCount ?? 0}
            subtitle={`${data?.replayedDeliveryCount ?? 0} replayed deliveries`}
            icon={<Activity size={16} />}
            accentColor="#38BDF8"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Max Broadcast Latency"
            value={`${data?.maxBroadcastDurationMs ?? 0} ms`}
            subtitle={`Last loop: ${data?.lastBroadcastDurationMs ?? 0} ms`}
            icon={<Server size={16} />}
            accentColor="#22C55E"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Backpressure / Gaps"
            value={`${data?.slowClientClosures ?? 0} / ${data?.gapRecoveryCount ?? 0}`}
            subtitle={`${data?.duplicateEventCount ?? 0} duplicates suppressed`}
            icon={<ShieldAlert size={16} />}
            accentColor="#F59E0B"
            loading={isLoading}
          />
        </Grid2>
      </Grid2>

      {/* Scaled Backend Instances Table */}
      <Card variant="outlined" sx={{ borderRadius: 1.5 }}>
        <CardContent sx={{ p: 2.5 }}>
          <Typography variant="h6" mb={2}>
            Connected Backend Instances
          </Typography>
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Instance ID</TableCell>
                  <TableCell>Generation / Host</TableCell>
                  <TableCell>Redis Pub/Sub</TableCell>
                  <TableCell align="right">Active WS</TableCell>
                  <TableCell align="right">Live Sent</TableCell>
                  <TableCell align="right">Replays</TableCell>
                  <TableCell align="right">Max Buffered</TableCell>
                  <TableCell>Heartbeat</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={8}>
                      <Skeleton height={34} />
                    </TableCell>
                  </TableRow>
                ) : (data?.instances.length ?? 0) === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center">
                      No active instance heartbeats detected.
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.instances.map((inst) => (
                    <TableRow key={inst.processGenerationId}>
                      <TableCell sx={{ fontWeight: 700 }}>{inst.instanceId}</TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">
                          {inst.processGenerationId} (PID {inst.pid})
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <AdminStatusChip status={inst.redisConnected ? 'HEALTHY' : 'DOWN'} />
                      </TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>
                        {inst.metrics.totalActiveConnections}
                      </TableCell>
                      <TableCell align="right">{inst.metrics.liveDeliveryCount}</TableCell>
                      <TableCell align="right">{inst.metrics.replayedDeliveryCount}</TableCell>
                      <TableCell align="right">{inst.metrics.maxBufferedBytes} B</TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">
                          {new Date(inst.updatedAt).toLocaleTimeString()}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      {/* Match Sequence Consistency */}
      {data && Object.keys(data.matches).length > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 1.5 }}>
          <CardContent sx={{ p: 2.5 }}>
            <Typography variant="h6" mb={1.5}>
              Per-Match Sequence Alignment
            </Typography>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Match ID</TableCell>
                    <TableCell align="right">Active WS Viewers</TableCell>
                    <TableCell align="right">Last Committed Seq</TableCell>
                    <TableCell align="right">Last Broadcast Seq</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {Object.entries(data.matches).map(([matchId, seqs]) => (
                    <TableRow key={matchId}>
                      <TableCell sx={{ fontWeight: 700 }}>{matchId}</TableCell>
                      <TableCell align="right">
                        {data.activeConnectionsByMatch[matchId] ?? 0}
                      </TableCell>
                      <TableCell align="right">#{seqs.lastCommittedSeq}</TableCell>
                      <TableCell align="right">#{seqs.lastBroadcastSeq}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
