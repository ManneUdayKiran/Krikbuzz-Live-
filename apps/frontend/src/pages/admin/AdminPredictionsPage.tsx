import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Grid2,
  MenuItem,
  Pagination,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Award, CheckCircle2, Target, Users } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminKpiCard } from '../../components/admin/AdminKpiCard';
import { AdminStatusChip } from '../../components/admin/AdminStatusChip';
import { useDocumentVisible } from '../../hooks/useDocumentVisible';
import {
  fetchAdminOversList,
  fetchAdminPredictionsList,
  fetchAdminPredictionsOverview,
} from '../../services/adminApi';

export function AdminPredictionsPage() {
  const isVisible = useDocumentVisible();
  const [matchId, setMatchId] = useState('demo');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'SUBMITTED' | 'LOCKED' | 'SCORED' | 'VOID'
  >('all');
  const [bucketFilter, setBucketFilter] = useState<'all' | '0-5' | '6-10' | '11+'>('all');
  const [page, setPage] = useState(1);

  const overviewQuery = useQuery({
    queryKey: ['admin', 'predictions-overview', matchId],
    queryFn: () => fetchAdminPredictionsOverview(matchId),
    refetchInterval: isVisible ? 8000 : false,
  });

  const listQuery = useQuery({
    queryKey: ['admin', 'predictions-list', { matchId, statusFilter, bucketFilter, page }],
    queryFn: () =>
      fetchAdminPredictionsList({
        matchId,
        status: statusFilter,
        bucket: bucketFilter,
        page,
        limit: 15,
      }),
    refetchInterval: isVisible ? 8000 : false,
    placeholderData: (prev) => prev,
  });

  const oversQuery = useQuery({
    queryKey: ['admin', 'predictions-overs', matchId],
    queryFn: () => fetchAdminOversList(matchId),
    refetchInterval: isVisible ? 10000 : false,
  });

  const kpis = overviewQuery.data?.kpis;
  const predictions = listQuery.data?.predictions ?? [];
  const pagination = listQuery.data?.pagination;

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
            Predictions & Leaderboard Monitoring
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            Read-only operational audit of over predictions, bucket distribution, settlement
            accuracy, and fan rankings.
          </Typography>
        </Box>
        <TextField
          size="small"
          label="Match ID"
          value={matchId}
          onChange={(e) => {
            setMatchId(e.target.value || 'demo');
            setPage(1);
          }}
          sx={{ width: 140 }}
        />
      </Stack>

      <Grid2 container spacing={2}>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Total Predictions"
            value={kpis?.totalPredictions ?? 0}
            subtitle={`${kpis?.submittedCount ?? 0} open • ${kpis?.lockedCount ?? 0} locked`}
            icon={<Target size={16} />}
            loading={overviewQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Scored / Void"
            value={`${kpis?.scoredCount ?? 0} / ${kpis?.voidCount ?? 0}`}
            subtitle={`${kpis?.exactHits ?? 0} exact (10pt) • ${kpis?.adjacentHits ?? 0} adj (3pt)`}
            icon={<CheckCircle2 size={16} />}
            accentColor="#22C55E"
            loading={overviewQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Points Awarded"
            value={kpis?.totalPointsAwarded ?? 0}
            subtitle="Current cycle settlement"
            icon={<Award size={16} />}
            accentColor="#F59E0B"
            loading={overviewQuery.isLoading}
          />
        </Grid2>
        <Grid2 size={{ xs: 6, md: 3 }}>
          <AdminKpiCard
            label="Active Predictors"
            value={kpis?.activePredictors ?? 0}
            subtitle="Participating fans"
            icon={<Users size={16} />}
            accentColor="#38BDF8"
            loading={overviewQuery.isLoading}
          />
        </Grid2>
      </Grid2>

      {overviewQuery.isError && (
        <Alert severity="error">
          {overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : 'Unable to load prediction analytics.'}
        </Alert>
      )}

      <Grid2 container spacing={2.5}>
        <Grid2 size={{ xs: 12, lg: 5 }}>
          <Card variant="outlined" sx={{ height: '100%', borderRadius: 1.5 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Typography variant="h6" mb={2}>
                Bucket Distribution
              </Typography>
              <Box sx={{ width: '100%', height: 240 }}>
                {overviewQuery.isLoading ? (
                  <Skeleton variant="rounded" height={230} />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overviewQuery.data?.bucketDistribution ?? []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                      <XAxis dataKey="bucket" stroke="#94A3B8" fontSize={12} />
                      <YAxis stroke="#94A3B8" fontSize={12} allowDecimals={false} />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#0B1629',
                          borderColor: '#1E314A',
                          borderRadius: 6,
                        }}
                      />
                      <Bar
                        dataKey="count"
                        name="Predictions"
                        fill="#38BDF8"
                        radius={[3, 3, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </Box>
            </CardContent>
          </Card>
        </Grid2>

        <Grid2 size={{ xs: 12, lg: 7 }}>
          <Card variant="outlined" sx={{ height: '100%', borderRadius: 1.5 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Typography variant="h6" mb={1.5}>
                Top Cycle Leaderboard
              </Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Rank</TableCell>
                      <TableCell>Fan</TableCell>
                      <TableCell align="right">Scored</TableCell>
                      <TableCell align="right">Hits (10 / 3)</TableCell>
                      <TableCell align="right">Accuracy</TableCell>
                      <TableCell align="right">Points</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(overviewQuery.data?.leaderboard ?? []).slice(0, 8).map((entry) => (
                      <TableRow key={entry.userId}>
                        <TableCell>#{entry.rank}</TableCell>
                        <TableCell sx={{ fontWeight: 700 }}>{entry.userName}</TableCell>
                        <TableCell align="right">{entry.scoredPredictions}</TableCell>
                        <TableCell align="right">
                          {entry.exactHits} / {entry.adjacentHits}
                        </TableCell>
                        <TableCell align="right">{entry.accuracyPct}%</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 800, color: 'primary.light' }}>
                          {entry.totalPoints}
                        </TableCell>
                      </TableRow>
                    ))}
                    {(overviewQuery.data?.leaderboard ?? []).length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6} align="center">
                          <Typography variant="caption" color="text.secondary">
                            No scored leaderboard entries for this cycle yet.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </CardContent>
          </Card>
        </Grid2>
      </Grid2>

      {/* Filters & Prediction Settlement Table */}
      <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center">
          <Typography variant="subtitle2" fontWeight={700} sx={{ flexGrow: 1 }}>
            Prediction Audit Feed
          </Typography>
          <TextField
            select
            size="small"
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as typeof statusFilter);
              setPage(1);
            }}
            sx={{ minWidth: 140 }}
          >
            <MenuItem value="all">All statuses</MenuItem>
            <MenuItem value="SUBMITTED">SUBMITTED</MenuItem>
            <MenuItem value="LOCKED">LOCKED</MenuItem>
            <MenuItem value="SCORED">SCORED</MenuItem>
            <MenuItem value="VOID">VOID</MenuItem>
          </TextField>
          <TextField
            select
            size="small"
            label="Bucket"
            value={bucketFilter}
            onChange={(e) => {
              setBucketFilter(e.target.value as typeof bucketFilter);
              setPage(1);
            }}
            sx={{ minWidth: 130 }}
          >
            <MenuItem value="all">All buckets</MenuItem>
            <MenuItem value="0-5">0-5</MenuItem>
            <MenuItem value="6-10">6-10</MenuItem>
            <MenuItem value="11+">11+</MenuItem>
          </TextField>
        </Stack>
      </Paper>

      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>User</TableCell>
              <TableCell>Cycle / Over</TableCell>
              <TableCell>Predicted</TableCell>
              <TableCell>Actual Outcome</TableCell>
              <TableCell>Status</TableCell>
              <TableCell align="right">Points</TableCell>
              <TableCell>Submitted</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {listQuery.isLoading ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Skeleton height={34} />
                </TableCell>
              </TableRow>
            ) : predictions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                  <Typography variant="body2" color="text.secondary">
                    No predictions match the selected filters.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              predictions.map((p) => (
                <TableRow key={p.id} hover>
                  <TableCell>
                    <Typography variant="subtitle2" fontWeight={700}>
                      {p.user.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {p.user.email}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    C{p.cycleNumber} • Inn {p.inningsNumber} • Ov {p.overNumber}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{p.bucket}</TableCell>
                  <TableCell>
                    {p.actualBucket
                      ? `${p.actualBucket} (${p.actualRuns ?? 0} runs)`
                      : 'Pending completion'}
                  </TableCell>
                  <TableCell>
                    <AdminStatusChip status={p.status} />
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800 }}>
                    {p.pointsAwarded}
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption" color="text.secondary">
                      {new Date(p.createdAt).toLocaleString()}
                    </Typography>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {pagination && pagination.totalPages > 1 && (
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="caption" color="text.secondary">
            Page {pagination.page} of {pagination.totalPages}
          </Typography>
          <Pagination
            count={pagination.totalPages}
            page={page}
            onChange={(_e, next) => setPage(next)}
            color="primary"
            size="small"
          />
        </Stack>
      )}

      {/* Over Lifecycle Breakdown */}
      {(oversQuery.data?.overs.length ?? 0) > 0 && (
        <Card variant="outlined" sx={{ borderRadius: 1.5 }}>
          <CardContent sx={{ p: 2.5 }}>
            <Typography variant="h6" mb={1.5}>
              Over Lifecycle & Prediction Settlement (Cycle #{oversQuery.data?.cycleNumber})
            </Typography>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Over</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Runs</TableCell>
                    <TableCell align="right">Wickets</TableCell>
                    <TableCell>Actual Bucket</TableCell>
                    <TableCell align="right">Predictions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {oversQuery.data?.overs.slice(-12).map((o) => (
                    <TableRow key={o.overId}>
                      <TableCell>
                        Inn {o.inningsNumber} • Ov {o.overNumber}
                      </TableCell>
                      <TableCell>
                        <AdminStatusChip status={o.status} />
                      </TableCell>
                      <TableCell align="right">{o.totalRuns}</TableCell>
                      <TableCell align="right">{o.wickets}</TableCell>
                      <TableCell>{o.actualBucket ?? '—'}</TableCell>
                      <TableCell align="right">{o.predictionCount}</TableCell>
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
