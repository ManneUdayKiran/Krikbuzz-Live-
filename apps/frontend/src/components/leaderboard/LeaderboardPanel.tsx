import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box,
  Button,
  Chip,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type { LeaderboardScope, PublicLeaderboardEntry } from '@krikbuzz/shared';
import { ArrowDown, ArrowUp, Award, Trophy } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useLeaderboard, usePredictionStats } from '../../hooks/usePredictions';
import { useMatchStore } from '../../stores/matchStore';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { EmptyState } from '../common/EmptyState';
import { ErrorState } from '../common/ErrorState';
import { TableCardSkeleton } from '../common/LoadingSkeleton';
import { PlayerAvatar } from '../common/PlayerAvatar';
import { SectionCard } from '../common/SectionCard';

const PODIUM_COLORS: Record<number, string> = {
  1: '#FACC15',
  2: '#CBD5E1',
  3: '#FB923C',
};

interface LeaderboardPanelProps {
  matchId: string;
  compact?: boolean;
}

export function LeaderboardPanel({ matchId, compact = false }: LeaderboardPanelProps) {
  const { user, status: authStatus } = useAuth();
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user);

  const liveCycle = useMatchStore((s) => s.currentCycle);
  const wsEntries = useMatchStore((s) => s.leaderboardEntries);
  const wsUpdatedAt = useMatchStore((s) => s.lastLeaderboardUpdatedAt);

  const [scope, setScope] = useState<LeaderboardScope>('current');
  const [page, setPage] = useState(1);
  const limit = compact ? 5 : 25;

  const leaderboardQuery = useLeaderboard(matchId, { scope, page, limit });
  const myStatsQuery = usePredictionStats(matchId);

  const scopeKey = `${matchId}:${scope}:${liveCycle ?? 'all'}`;
  const prevScopeKeyRef = useRef<string>(scopeKey);
  const prevRanksRef = useRef<Map<string, number>>(new Map());
  const [deltas, setDeltas] = useState<Record<string, number>>({});

  // Use authoritative REST query, overlaid with live WS Top-20 entries on page 1 current cycle when newer.
  const baseEntries: PublicLeaderboardEntry[] = useMemo(() => {
    if (
      scope === 'current' &&
      page === 1 &&
      wsEntries &&
      wsEntries.length > 0 &&
      !leaderboardQuery.data
    ) {
      return wsEntries.slice(0, limit);
    }
    if (scope === 'current' && page === 1 && wsEntries && wsUpdatedAt && leaderboardQuery.data) {
      return wsEntries.slice(0, limit);
    }
    return leaderboardQuery.data?.leaderboard ?? [];
  }, [scope, page, wsEntries, leaderboardQuery.data, wsUpdatedAt, limit]);

  useEffect(() => {
    if (prevScopeKeyRef.current !== scopeKey) {
      prevScopeKeyRef.current = scopeKey;
      prevRanksRef.current = new Map();
      setDeltas({});
    }

    if (baseEntries.length === 0) {
      return;
    }

    const nextDeltas: Record<string, number> = {};
    const nextMap = new Map<string, number>(prevRanksRef.current);

    for (const row of baseEntries) {
      const prevRank = prevRanksRef.current.get(row.userId);
      if (prevRank !== undefined && prevRank !== row.rank) {
        nextDeltas[row.userId] = prevRank - row.rank;
      }
      nextMap.set(row.userId, row.rank);
    }

    prevRanksRef.current = nextMap;
    if (Object.keys(nextDeltas).length > 0) {
      setDeltas(nextDeltas);
    }
  }, [scopeKey, baseEntries]);

  const userInList = user ? baseEntries.some((e) => e.userId === user.id) : false;
  const personalRank = myStatsQuery.data?.rank ?? null;

  return (
    <SectionCard
      title="Fan Leaderboard"
      subtitle={
        scope === 'current' && liveCycle ? `Match Cycle #${liveCycle}` : 'All-time match standings'
      }
      action={
        <Stack direction="row" spacing={0.75} alignItems="center">
          {!compact && (
            <>
              <Chip
                size="small"
                clickable
                label="Current Cycle"
                aria-pressed={scope === 'current'}
                color={scope === 'current' ? 'primary' : 'default'}
                onClick={() => {
                  setScope('current');
                  setPage(1);
                }}
              />
              <Chip
                size="small"
                clickable
                label="All Cycles"
                aria-pressed={scope === 'all'}
                color={scope === 'all' ? 'primary' : 'default'}
                onClick={() => {
                  setScope('all');
                  setPage(1);
                }}
              />
            </>
          )}
          <Trophy size={18} color={DESIGN_TOKENS.colors.secondaryMain} aria-hidden="true" />
        </Stack>
      }
    >
      <Stack spacing={2}>
        {leaderboardQuery.isError && (
          <ErrorState
            title="Could not load leaderboard"
            message={
              leaderboardQuery.error instanceof Error
                ? leaderboardQuery.error.message
                : 'Unable to fetch standings.'
            }
            onRetry={() => {
              void leaderboardQuery.refetch();
            }}
          />
        )}

        {leaderboardQuery.isLoading && baseEntries.length === 0 ? (
          <TableCardSkeleton rows={compact ? 3 : 6} />
        ) : baseEntries.length === 0 ? (
          <EmptyState
            title="No leaderboard standings yet"
            description="Submit over predictions to claim the top spot once the first over finishes."
          />
        ) : (
          <>
            {!compact && page === 1 && baseEntries.length >= 1 && (
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25}>
                {baseEntries.slice(0, 3).map((entry) => {
                  const accent = PODIUM_COLORS[entry.rank] ?? DESIGN_TOKENS.colors.textSecondary;
                  const isSelf = user?.id === entry.userId;
                  return (
                    <Box
                      key={entry.userId}
                      sx={{
                        flex: 1,
                        p: 1.5,
                        borderRadius: '6px',
                        backgroundColor: isSelf
                          ? 'rgba(34, 197, 94, 0.12)'
                          : DESIGN_TOKENS.colors.bgElevated,
                        border: `1px solid ${isSelf ? DESIGN_TOKENS.colors.primaryMain : `${accent}55`}`,
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <Award size={16} color={accent} aria-hidden="true" />
                          <Typography variant="caption" fontWeight={800} sx={{ color: accent }}>
                            RANK #{entry.rank}
                          </Typography>
                        </Stack>
                        {isSelf && (
                          <Chip
                            size="small"
                            label="You"
                            color="primary"
                            sx={{ height: 18, fontSize: '0.65rem' }}
                          />
                        )}
                      </Stack>
                      <Typography variant="subtitle1" fontWeight={700} noWrap sx={{ mt: 0.6 }}>
                        {entry.name}
                      </Typography>
                      <Typography
                        variant="body2"
                        fontWeight={800}
                        sx={{
                          color: DESIGN_TOKENS.colors.primaryLight,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {entry.points} pts · {entry.accuracy.toFixed(0)}% acc
                      </Typography>
                    </Box>
                  );
                })}
              </Stack>
            )}

            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table size="small" aria-label="Prediction leaderboard">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ pl: 0, color: 'text.secondary', fontWeight: 700 }}>
                      RANK
                    </TableCell>
                    <TableCell sx={{ color: 'text.secondary', fontWeight: 700 }}>FAN</TableCell>
                    {!compact && (
                      <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                        EXACT
                      </TableCell>
                    )}
                    <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                      ACC
                    </TableCell>
                    <TableCell
                      align="right"
                      sx={{ pr: 0, color: 'text.secondary', fontWeight: 700 }}
                    >
                      PTS
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {baseEntries.map((row) => {
                    const isSelf = user?.id === row.userId;
                    const delta = deltas[row.userId];

                    return (
                      <TableRow
                        key={row.userId}
                        sx={{
                          backgroundColor: isSelf ? 'rgba(34, 197, 94, 0.1)' : 'transparent',
                          '&:last-child td': { borderBottom: 0 },
                        }}
                      >
                        <TableCell
                          sx={{ pl: 0, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}
                        >
                          <Stack direction="row" spacing={0.5} alignItems="center">
                            <Box
                              component="span"
                              sx={{ color: PODIUM_COLORS[row.rank] ?? 'text.primary' }}
                            >
                              #{row.rank}
                            </Box>
                            {delta !== undefined && delta > 0 && (
                              <ArrowUp
                                size={12}
                                color={DESIGN_TOKENS.colors.success}
                                aria-label={`Moved up ${delta}`}
                              />
                            )}
                            {delta !== undefined && delta < 0 && (
                              <ArrowDown
                                size={12}
                                color={DESIGN_TOKENS.colors.error}
                                aria-label={`Moved down ${Math.abs(delta)}`}
                              />
                            )}
                          </Stack>
                        </TableCell>

                        <TableCell sx={{ maxWidth: 180 }}>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <PlayerAvatar name={row.name} highlight={isSelf} size={24} />
                            <Typography variant="body2" fontWeight={isSelf ? 700 : 600} noWrap>
                              {row.name}
                            </Typography>
                            {isSelf && (
                              <Chip
                                size="small"
                                label="You"
                                color="primary"
                                sx={{ height: 18, fontSize: '0.65rem' }}
                              />
                            )}
                          </Stack>
                        </TableCell>

                        {!compact && (
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                            {row.correctPredictions}
                          </TableCell>
                        )}

                        <TableCell
                          align="right"
                          sx={{ fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}
                        >
                          {row.accuracy.toFixed(0)}%
                        </TableCell>

                        <TableCell
                          align="right"
                          sx={{
                            pr: 0,
                            fontWeight: 800,
                            fontVariantNumeric: 'tabular-nums',
                            color: DESIGN_TOKENS.colors.primaryLight,
                          }}
                        >
                          {row.points}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>

            {/* Show caller's rank separately when outside visible top entries */}
            {isAuthenticated && !userInList && personalRank !== null && myStatsQuery.data && (
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: '6px',
                  backgroundColor: 'rgba(56, 189, 248, 0.1)',
                  border: `1px solid ${DESIGN_TOKENS.colors.secondaryMain}55`,
                }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="body2" fontWeight={700}>
                    Your Standing: Rank #{personalRank}
                  </Typography>
                  <Typography
                    variant="body2"
                    fontWeight={800}
                    sx={{
                      color: DESIGN_TOKENS.colors.secondaryMain,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {myStatsQuery.data.totalPoints} pts
                  </Typography>
                </Stack>
              </Box>
            )}

            {!compact && (page > 1 || leaderboardQuery.data?.hasMore) && (
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Button
                  size="small"
                  variant="outlined"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Typography variant="caption" color="text.secondary">
                  Page {page}
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={!leaderboardQuery.data?.hasMore}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </Stack>
            )}
          </>
        )}

        {wsUpdatedAt && (
          <Typography variant="caption" color="text.secondary">
            Last live leaderboard update: {new Date(wsUpdatedAt).toLocaleTimeString()}
          </Typography>
        )}

        {compact && (
          <Button
            component={RouterLink}
            to={`/match/${matchId}/leaderboard`}
            size="small"
            variant="text"
            color="secondary"
            sx={{ alignSelf: 'flex-start', px: 0 }}
          >
            Full Leaderboard →
          </Button>
        )}
      </Stack>
    </SectionCard>
  );
}
