import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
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
import { Activity, ExternalLink, Lock, Play, RefreshCw, Trophy } from 'lucide-react';
import { AdminStatusChip } from '../../components/admin/AdminStatusChip';
import { useAdminToast } from '../../components/admin/adminToastStore';
import { BattingScorecard } from '../../components/batting/BattingScorecard';
import { BowlingScorecard } from '../../components/bowling/BowlingScorecard';
import { LastSixBalls } from '../../components/scoreboard/LastSixBalls';
import { useDocumentVisible } from '../../hooks/useDocumentVisible';
import { useMatchInfo, useScorecard } from '../../hooks/useMatchQueries';
import { useMatchSocket } from '../../hooks/useMatchSocket';
import { fetchAdminMatches, triggerManualBallSimulation } from '../../services/adminApi';
import { useMatchStore } from '../../stores/matchStore';

export function AdminMatchesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useAdminToast();
  const isVisible = useDocumentVisible();

  const [selectedMatchId, setSelectedMatchId] = useState('demo');
  useMatchSocket(selectedMatchId);

  const liveSeq = useMatchStore((s) => s.lastProcessedSeq);
  const recentBalls = useMatchStore((s) => s.recentDeliveries);
  const freeHitPending = useMatchStore((s) => s.freeHitPending);
  const connectionStatus = useMatchStore((s) => s.connectionStatus);
  const liveInnings = useMatchStore((s) => s.currentInnings);
  const liveBowlerId = useMatchStore((s) => s.bowler?.id ?? null);
  const battingTeam = useMatchStore((s) => s.battingTeam);
  const bowlingTeam = useMatchStore((s) => s.bowlingTeam);
  const runs = useMatchStore((s) => s.score);
  const wickets = useMatchStore((s) => s.wickets);
  const overs = useMatchStore((s) => s.overs);
  const target = useMatchStore((s) => s.target);

  const matchesQuery = useQuery({
    queryKey: ['admin', 'matches'],
    queryFn: fetchAdminMatches,
    refetchInterval: isVisible ? 5000 : false,
  });

  const scorecardQuery = useScorecard(selectedMatchId);
  const infoQuery = useMatchInfo(selectedMatchId);

  const simulateMutation = useMutation({
    mutationFn: (matchId: string) => triggerManualBallSimulation(matchId),
    onSuccess: (res) => {
      showToast(
        `Simulated ball #${res.ball.seq} — Score ${res.score.runs}/${res.score.wickets} (${res.score.overs})`,
        'success',
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'matches'] });
      void queryClient.invalidateQueries({ queryKey: ['match', selectedMatchId, 'scorecard'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Manual ball simulation failed', 'error');
    },
  });

  const matches = matchesQuery.data?.matches ?? [];
  const simHealth = matchesQuery.data?.simulatorHealth;
  const activeSummary = matches.find((m) => m.id === selectedMatchId) ?? matches[0] ?? null;

  const activeCard =
    scorecardQuery.data?.innings.find((i) => i.inningsNumber === (liveInnings ?? 1)) ??
    scorecardQuery.data?.innings[0] ??
    null;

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
            Match Management & Simulator
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            Inspect live T20 match progression, simulator cadence, scorecards, and execute audited
            manual delivery simulations.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.25}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<RefreshCw size={15} />}
            onClick={() => {
              void matchesQuery.refetch();
              void scorecardQuery.refetch();
            }}
          >
            Refresh
          </Button>
          <Button
            variant="contained"
            size="small"
            color="primary"
            startIcon={
              simulateMutation.isPending ? (
                <CircularProgress size={14} color="inherit" />
              ) : (
                <Play size={15} />
              )
            }
            disabled={simulateMutation.isPending || !activeSummary}
            onClick={() => simulateMutation.mutate(activeSummary?.id ?? selectedMatchId)}
          >
            Simulate Next Ball
          </Button>
        </Stack>
      </Stack>

      {simHealth && (
        <Alert
          severity={
            simHealth.status === 'HEALTHY'
              ? 'success'
              : simHealth.status === 'DEGRADED'
                ? 'warning'
                : 'info'
          }
          icon={<Activity size={18} />}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1}
          >
            <Typography variant="body2" fontWeight={600}>
              Continuous Demo Simulator: {simHealth.status} — {simHealth.note}
            </Typography>
            <Chip
              size="small"
              icon={<Lock size={12} />}
              label="demo continuous engine protected (no stop/reset)"
              sx={{ borderRadius: 1 }}
            />
          </Stack>
        </Alert>
      )}

      {matchesQuery.isError && (
        <Alert severity="error">
          {matchesQuery.error instanceof Error
            ? matchesQuery.error.message
            : 'Unable to load match telemetry.'}
        </Alert>
      )}

      {/* Match Registry Table */}
      <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Match</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Cycle / Inn</TableCell>
              <TableCell>Score</TableCell>
              <TableCell align="right">Committed Seq</TableCell>
              <TableCell align="right">Lag</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {matchesQuery.isLoading ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Skeleton height={36} />
                </TableCell>
              </TableRow>
            ) : matches.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                  <Typography variant="body2" color="text.secondary">
                    No matches seeded in database.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              matches.map((m) => {
                const isSelected = m.id === selectedMatchId;
                return (
                  <TableRow key={m.id} selected={isSelected} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Trophy size={15} color="#22C55E" />
                        <Box>
                          <Typography variant="subtitle2" fontWeight={700}>
                            {m.title}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            ID: {m.id} {m.isDemo ? '• Continuous Demo' : ''}
                          </Typography>
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <AdminStatusChip status={m.status.toUpperCase()} />
                    </TableCell>
                    <TableCell>
                      Cycle #{m.cycleNumber} • Inn {m.inningsNumber}
                    </TableCell>
                    <TableCell>
                      {m.score ? (
                        <Typography variant="body2" fontWeight={700}>
                          {m.battingTeam?.shortName} {m.score.runs}/{m.score.wickets} (
                          {m.score.overs})
                        </Typography>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>
                      #{m.currentSeq}
                    </TableCell>
                    <TableCell align="right">
                      {m.simulatorLagSeconds !== null ? `${m.simulatorLagSeconds}s` : '—'}
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Button
                          size="small"
                          variant={isSelected ? 'contained' : 'outlined'}
                          onClick={() => setSelectedMatchId(m.id)}
                        >
                          {isSelected ? 'Inspecting' : 'Inspect'}
                        </Button>
                        <Button
                          size="small"
                          variant="text"
                          endIcon={<ExternalLink size={14} />}
                          onClick={() => navigate(`/match/${m.id}`)}
                        >
                          Fan View
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Live Match Detail & Control Panel */}
      <Grid2 container spacing={2.5}>
        <Grid2 size={{ xs: 12, lg: 5 }}>
          <Card variant="outlined" sx={{ borderRadius: 1.5, height: '100%' }}>
            <CardContent sx={{ p: 2.5 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="h6">Live Feed ({selectedMatchId})</Typography>
                <AdminStatusChip status={connectionStatus} />
              </Stack>

              <Box
                sx={{
                  p: 2,
                  borderRadius: 1,
                  bgcolor: 'rgba(15, 23, 42, 0.7)',
                  border: '1px solid',
                  borderColor: 'divider',
                  mb: 2,
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  {battingTeam?.name ?? 'Batting'} vs {bowlingTeam?.name ?? 'Bowling'} • Seq #
                  {liveSeq}
                </Typography>
                <Typography variant="h4" fontWeight={800} sx={{ mt: 0.5 }}>
                  {runs}/{wickets}{' '}
                  <Typography component="span" variant="h6" color="text.secondary">
                    ({overs} ov)
                  </Typography>
                </Typography>
                {target !== null && (
                  <Typography variant="caption" color="primary.light" fontWeight={700}>
                    Target: {target}
                  </Typography>
                )}
              </Box>

              <LastSixBalls recentDeliveries={recentBalls} freeHitPending={freeHitPending} />

              <Box sx={{ mt: 2.5 }}>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  Recent Deliveries & AI Commentary
                </Typography>
                <Stack spacing={1}>
                  {recentBalls
                    .slice(-5)
                    .reverse()
                    .map((b) => (
                      <Paper key={b.seq} variant="outlined" sx={{ p: 1.25 }}>
                        <Stack direction="row" justifyContent="space-between" mb={0.25}>
                          <Typography variant="caption" fontWeight={700}>
                            Over {b.displayBall} • Seq #{b.seq}
                          </Typography>
                          <Typography variant="caption" color="primary.light" fontWeight={700}>
                            {b.runs} run(s){b.isWicket ? ' • WICKET' : ''}
                          </Typography>
                        </Stack>
                        <Typography variant="caption" color="text.secondary">
                          {b.commentary || 'Commentary generating...'}
                        </Typography>
                      </Paper>
                    ))}
                </Stack>
              </Box>
            </CardContent>
          </Card>
        </Grid2>

        <Grid2 size={{ xs: 12, lg: 7 }}>
          <Stack spacing={2}>
            {infoQuery.data?.recentCycles && infoQuery.data.recentCycles.length > 0 && (
              <Paper variant="outlined" sx={{ p: 2, borderRadius: 1.5 }}>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  Recent Match Cycles ({selectedMatchId})
                </Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {infoQuery.data.recentCycles.slice(0, 6).map((c) => (
                    <Chip
                      key={c.cycleNumber}
                      size="small"
                      label={`Cycle #${c.cycleNumber}: ${c.resultDescription ?? c.status}`}
                      sx={{ borderRadius: 1 }}
                    />
                  ))}
                </Stack>
              </Paper>
            )}

            {scorecardQuery.isLoading ? (
              <Skeleton variant="rounded" height={340} />
            ) : activeCard ? (
              <Stack spacing={2}>
                <BattingScorecard
                  teamName={activeCard.team}
                  batting={activeCard.batting}
                  didNotBat={activeCard.didNotBat}
                  extras={activeCard.extras}
                  totalRuns={activeCard.runs}
                  wickets={activeCard.wickets}
                  overs={activeCard.overs}
                  runRate={activeCard.runRate}
                />
                <BowlingScorecard
                  title="Bowling Figures"
                  bowling={activeCard.bowling}
                  activeBowlerId={liveBowlerId}
                />
              </Stack>
            ) : (
              <Alert severity="info">Scorecard will populate after the first delivery.</Alert>
            )}
          </Stack>
        </Grid2>
      </Grid2>
    </Stack>
  );
}
