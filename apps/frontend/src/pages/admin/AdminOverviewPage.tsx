import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Grid2,
  Skeleton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import type { AdminTimeRange } from '@krikbuzz/shared';
import {
  Activity,
  Bot,
  Database,
  MessageSquareOff,
  Radio,
  RefreshCw,
  Server,
  ShieldAlert,
  Sparkles,
  Target,
  Trophy,
  Users,
  Wifi,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminKpiCard } from '../../components/admin/AdminKpiCard';
import { AdminStatusChip } from '../../components/admin/AdminStatusChip';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentVisible } from '../../hooks/useDocumentVisible';
import { fetchAdminOverview } from '../../services/adminApi';

export function AdminOverviewPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isVisible = useDocumentVisible();
  const [range, setRange] = useState<AdminTimeRange>('24h');

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'overview', range],
    queryFn: () => fetchAdminOverview(range),
    refetchInterval: isVisible ? 8000 : false,
    staleTime: 4000,
  });

  const firstName = user?.name.trim().split(/\s+/)[0] || 'Administrator';
  const kpis = data?.kpis;
  const health = data?.health;
  const liveMatch = data?.liveMatch;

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
            Admin Overview
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            Welcome back, {firstName}. Live system telemetry, match progression, and platform KPIs.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.25} alignItems="center">
          <Button
            variant="outlined"
            size="small"
            startIcon={<RefreshCw size={15} />}
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            Refresh
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={<Trophy size={15} />}
            onClick={() => navigate('/admin/matches')}
          >
            Match Controls
          </Button>
        </Stack>
      </Stack>

      {isError && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void refetch()}>
              Retry
            </Button>
          }
        >
          {error instanceof Error ? error.message : 'Unable to load admin overview telemetry.'}
        </Alert>
      )}

      {/* KPI Strip — 10 real metrics */}
      <Grid2 container spacing={2}>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="Total Users"
            value={kpis?.totalUsers ?? 0}
            subtitle={`${kpis?.activeUsers ?? 0} active`}
            icon={<Users size={16} />}
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="Suspended"
            value={kpis?.suspendedUsers ?? 0}
            subtitle="Inactive accounts"
            icon={<ShieldAlert size={16} />}
            accentColor="#EF4444"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="Live Matches"
            value={kpis?.activeMatches ?? 0}
            subtitle="Continuous T20 cycles"
            icon={<Radio size={16} />}
            accentColor="#22C55E"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="Deliveries Logged"
            value={kpis?.totalDeliveriesLogged ?? 0}
            subtitle="Persistent ball records"
            icon={<Activity size={16} />}
            accentColor="#38BDF8"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="WS Connections"
            value={kpis?.activeWebSocketConnections ?? 0}
            subtitle={`${health?.websocket.activeInstances ?? 1} active instance(s)`}
            icon={<Wifi size={16} />}
            accentColor="#22C55E"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="Chat Messages"
            value={kpis?.totalChatMessages ?? 0}
            subtitle="Visible approved chat"
            icon={<Users size={16} />}
            accentColor="#38BDF8"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="Blocked Chats"
            value={kpis?.blockedMessages ?? 0}
            subtitle="Moderation enforced"
            icon={<MessageSquareOff size={16} />}
            accentColor="#F59E0B"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="Predictions"
            value={kpis?.totalPredictions ?? 0}
            subtitle="Submitted & settled"
            icon={<Target size={16} />}
            accentColor="#38BDF8"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="AI Commentary"
            value={`${kpis?.aiCommentaryCoveragePct ?? 0}%`}
            subtitle="Groq grounded coverage"
            icon={<Sparkles size={16} />}
            accentColor="#A855F7"
            loading={isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, sm: 4, md: 2.4 }}>
          <AdminKpiCard
            label="Worker Queue"
            value={health?.worker.pendingOutboxCount ?? 0}
            subtitle={`${health?.worker.failedOutboxCount ?? 0} failed outbox`}
            icon={<Server size={16} />}
            accentColor="#F59E0B"
            loading={isLoading}
          />
        </Grid2>
      </Grid2>

      {/* Live Match Snapshot + System Health */}
      <Grid2 container spacing={2.5}>
        <Grid2 size={{ xs: 12, lg: 6 }}>
          <Card variant="outlined" sx={{ height: '100%', borderRadius: 1.5 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="h6">Live Match Snapshot</Typography>
                {liveMatch && <AdminStatusChip status={liveMatch.status.toUpperCase()} />}
              </Stack>

              {isLoading ? (
                <Skeleton variant="rounded" height={150} />
              ) : liveMatch ? (
                <Stack spacing={2}>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={700}>
                      {liveMatch.title}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Match ID: {liveMatch.id} • Cycle #{liveMatch.cycleNumber} • Innings{' '}
                      {liveMatch.inningsNumber} • Seq #{liveMatch.currentSeq}
                    </Typography>
                  </Box>

                  <Box
                    sx={{
                      p: 2,
                      borderRadius: 1,
                      bgcolor: 'rgba(15, 23, 42, 0.7)',
                      border: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="baseline"
                      flexWrap="wrap"
                      gap={1}
                    >
                      <Typography variant="subtitle2" fontWeight={700}>
                        {liveMatch.battingTeam?.name ?? 'Batting Team'} vs{' '}
                        {liveMatch.bowlingTeam?.name ?? 'Bowling Team'}
                      </Typography>
                      <Typography
                        variant="h5"
                        fontWeight={800}
                        color="primary.light"
                        sx={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {liveMatch.score
                          ? `${liveMatch.score.runs}/${liveMatch.score.wickets} (${liveMatch.score.overs} ov)`
                          : 'Waiting for first ball'}
                      </Typography>
                    </Stack>
                    {liveMatch.score && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ mt: 0.5, display: 'block' }}
                      >
                        Run Rate: {liveMatch.score.runRate} • Simulator lag:{' '}
                        {liveMatch.simulatorLagSeconds !== null
                          ? `${liveMatch.simulatorLagSeconds}s`
                          : 'N/A'}
                      </Typography>
                    )}
                  </Box>

                  <Stack direction="row" spacing={1.5}>
                    <Button
                      variant="contained"
                      size="small"
                      onClick={() => navigate('/admin/matches')}
                    >
                      Open Match Control
                    </Button>
                    <Button
                      variant="outlined"
                      size="small"
                      onClick={() => navigate(`/match/${liveMatch.id}`)}
                    >
                      View Fan Feed
                    </Button>
                  </Stack>
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No matches found in PostgreSQL.
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid2>

        <Grid2 size={{ xs: 12, lg: 6 }}>
          <Card variant="outlined" sx={{ height: '100%', borderRadius: 1.5 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="h6">Platform Service Health</Typography>
                <Typography variant="caption" color="text.secondary">
                  Updated {data ? new Date(data.generatedAt).toLocaleTimeString() : '—'}
                </Typography>
              </Stack>

              {isLoading || !health ? (
                <Skeleton variant="rounded" height={170} />
              ) : (
                <Grid2 container spacing={1.5}>
                  {[
                    {
                      name: 'PostgreSQL',
                      status: health.database.status,
                      detail: health.database.detail,
                      icon: <Database size={15} />,
                    },
                    {
                      name: 'Redis Pub/Sub',
                      status: health.redis.status,
                      detail: health.redis.detail,
                      icon: <Server size={15} />,
                    },
                    {
                      name: 'WebSocket Hub',
                      status: health.websocket.status,
                      detail: `${health.websocket.activeInstances} instance(s), ${health.websocket.totalConnections} clients`,
                      icon: <Wifi size={15} />,
                    },
                    {
                      name: 'T20 Simulator',
                      status: health.simulator.status,
                      detail: health.simulator.note,
                      icon: <Activity size={15} />,
                    },
                    {
                      name: 'Background Worker',
                      status: health.worker.status,
                      detail: health.worker.note,
                      icon: <Server size={15} />,
                    },
                    {
                      name: 'Groq AI Provider',
                      status: health.ai.status,
                      detail: `${health.ai.groqConfigured ? 'Configured' : 'Key missing'} • ${health.ai.fallbackRatePct}% fallback`,
                      icon: <Bot size={15} />,
                    },
                  ].map((svc) => (
                    <Grid2 size={{ xs: 12, sm: 6 }} key={svc.name}>
                      <Box
                        sx={{
                          p: 1.5,
                          borderRadius: 1,
                          border: '1px solid',
                          borderColor: 'divider',
                          bgcolor: 'rgba(11, 22, 41, 0.7)',
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Box sx={{ color: 'text.secondary', display: 'flex' }}>{svc.icon}</Box>
                            <Typography variant="subtitle2" fontWeight={700}>
                              {svc.name}
                            </Typography>
                          </Stack>
                          <AdminStatusChip status={svc.status} />
                        </Stack>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: 'block', mt: 0.75 }}
                        >
                          {svc.detail}
                        </Typography>
                      </Box>
                    </Grid2>
                  ))}
                </Grid2>
              )}
            </CardContent>
          </Card>
        </Grid2>
      </Grid2>

      {/* Historical Analytics Chart + Recent Activity */}
      <Grid2 container spacing={2.5}>
        <Grid2 size={{ xs: 12, lg: 8 }}>
          <Card variant="outlined" sx={{ borderRadius: 1.5 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1.5}
                mb={2}
              >
                <Box>
                  <Typography variant="h6">Platform Throughput & AI Activity</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Real aggregated PostgreSQL counts across deliveries, chat, predictions & Ask AI
                  </Typography>
                </Box>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={range}
                  onChange={(_e, next: AdminTimeRange | null) => {
                    if (next) setRange(next);
                  }}
                >
                  <ToggleButton value="1h">1h</ToggleButton>
                  <ToggleButton value="24h">24h</ToggleButton>
                  <ToggleButton value="7d">7d</ToggleButton>
                </ToggleButtonGroup>
              </Stack>

              <Box sx={{ width: '100%', height: 300 }}>
                {isLoading ? (
                  <Skeleton variant="rounded" height={290} />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data?.analyticsSeries ?? []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                      <YAxis stroke="#94A3B8" fontSize={11} allowDecimals={false} />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#0B1629',
                          borderColor: '#1E314A',
                          borderRadius: 6,
                          color: '#F8FAFC',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="balls" name="Deliveries" fill="#22C55E" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="chats" name="Chats" fill="#38BDF8" radius={[2, 2, 0, 0]} />
                      <Bar
                        dataKey="predictions"
                        name="Predictions"
                        fill="#A855F7"
                        radius={[2, 2, 0, 0]}
                      />
                      <Bar
                        dataKey="aiQuestions"
                        name="Ask AI"
                        fill="#F59E0B"
                        radius={[2, 2, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </Box>
            </CardContent>
          </Card>
        </Grid2>

        <Grid2 size={{ xs: 12, lg: 4 }}>
          <Card variant="outlined" sx={{ height: '100%', borderRadius: 1.5 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="h6">Recent Activity</Typography>
                <Button size="small" onClick={() => navigate('/admin/logs')}>
                  Audit Logs
                </Button>
              </Stack>

              {isLoading ? (
                <Skeleton variant="rounded" height={260} />
              ) : (data?.recentActivity.length ?? 0) === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No recent events recorded yet.
                </Typography>
              ) : (
                <Stack divider={<Divider flexItem />} spacing={1.25}>
                  {data?.recentActivity.slice(0, 7).map((item) => (
                    <Box key={item.id}>
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        spacing={1}
                      >
                        <Typography variant="subtitle2" fontWeight={700} noWrap>
                          {item.title}
                        </Typography>
                        <AdminStatusChip status={item.status} />
                      </Stack>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: 'block' }}
                      >
                        {item.detail}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.disabled"
                        sx={{ fontSize: '0.68rem' }}
                      >
                        {item.actorName ? `${item.actorName} • ` : ''}
                        {new Date(item.createdAt).toLocaleString()}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Grid2>
      </Grid2>
    </Stack>
  );
}
