import { Link as RouterLink, useParams } from 'react-router-dom';
import { Box, Button, Chip, Grid2, Stack, Typography } from '@mui/material';
import { DEMO_MATCH_ID } from '@krikbuzz/shared';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { TableCardSkeleton } from '../components/common/LoadingSkeleton';
import { SectionCard } from '../components/common/SectionCard';
import { TeamBadge } from '../components/common/TeamBadge';
import { PlayingXI } from '../components/match/PlayingXI';
import { useMatchInfo } from '../hooks/useMatchQueries';
import { useMatchStore } from '../stores/matchStore';
import { DESIGN_TOKENS } from '../theme/tokens';

export function MatchInfoPage() {
  const { matchId = DEMO_MATCH_ID } = useParams();
  const currentCycle = useMatchStore((s) => s.currentCycle);
  const infoQuery = useMatchInfo(matchId, currentCycle ?? undefined);

  if (infoQuery.isError) {
    return (
      <ErrorState
        title="Could not load match information"
        message={
          infoQuery.error instanceof Error
            ? infoQuery.error.message
            : 'Unable to fetch match details.'
        }
        onRetry={() => {
          void infoQuery.refetch();
        }}
      />
    );
  }

  if (infoQuery.isLoading || !infoQuery.data) {
    return (
      <Stack spacing={2}>
        <TableCardSkeleton rows={4} />
        <TableCardSkeleton rows={6} />
      </Stack>
    );
  }

  const info = infoQuery.data;
  const firstBattingTeam =
    info.firstBattingTeamId === info.teamA.id
      ? info.teamA
      : info.firstBattingTeamId === info.teamB.id
        ? info.teamB
        : null;
  const tossWinnerTeam =
    info.tossWinnerTeamId === info.teamA.id
      ? info.teamA
      : info.tossWinnerTeamId === info.teamB.id
        ? info.teamB
        : null;

  return (
    <Stack spacing={2.5}>
      <SectionCard
        title="Match Overview & Facts"
        subtitle={info.isDemo ? 'Simulated Continuous T20 Match' : `${info.format} Match`}
        action={
          <Button component={RouterLink} to={`/match/${matchId}`} size="small" color="secondary">
            Return to Live
          </Button>
        }
      >
        <Grid2 container spacing={2}>
          <Grid2 size={{ xs: 12, sm: 6, md: 3 }}>
            <Typography variant="caption" color="text.secondary">
              MATCH
            </Typography>
            <Typography variant="body1" fontWeight={700}>
              {info.title}
            </Typography>
          </Grid2>
          <Grid2 size={{ xs: 6, sm: 3, md: 2 }}>
            <Typography variant="caption" color="text.secondary">
              FORMAT
            </Typography>
            <Typography variant="body1" fontWeight={700}>
              {info.format} ({info.oversPerInnings} ov)
            </Typography>
          </Grid2>
          <Grid2 size={{ xs: 6, sm: 3, md: 2 }}>
            <Typography variant="caption" color="text.secondary">
              CYCLE
            </Typography>
            <Typography variant="body1" fontWeight={700}>
              {info.currentCycleNumber ? `#${info.currentCycleNumber}` : '—'}
            </Typography>
          </Grid2>
          <Grid2 size={{ xs: 12, sm: 6, md: 5 }}>
            <Typography variant="caption" color="text.secondary">
              TEAMS
            </Typography>
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ mt: 0.5 }}
              flexWrap="wrap"
            >
              <TeamBadge
                shortName={info.teamA.shortName}
                name={info.teamA.name}
                primaryColor={info.teamA.primaryColor}
                size="sm"
              />
              <Typography variant="caption" color="text.secondary">
                vs
              </Typography>
              <TeamBadge
                shortName={info.teamB.shortName}
                name={info.teamB.name}
                primaryColor={info.teamB.primaryColor}
                size="sm"
              />
            </Stack>
          </Grid2>
          {firstBattingTeam && (
            <Grid2 size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption" color="text.secondary">
                FIRST BATTING TEAM
              </Typography>
              <Typography variant="body2" fontWeight={600}>
                {firstBattingTeam.name}
              </Typography>
            </Grid2>
          )}
          {tossWinnerTeam && (
            <Grid2 size={{ xs: 12, sm: 6 }}>
              <Typography variant="caption" color="text.secondary">
                TOSS WINNER
              </Typography>
              <Typography variant="body2" fontWeight={600}>
                {tossWinnerTeam.name}
              </Typography>
            </Grid2>
          )}
        </Grid2>
      </SectionCard>

      <PlayingXI teamA={info.teamA} teamB={info.teamB} />

      <SectionCard title="Recent Match Cycles" subtitle="Completed and active match cycles">
        {info.recentCycles.length === 0 ? (
          <EmptyState
            title="No historical match cycles"
            description="Completed cycle results will appear here once a match cycle finishes."
          />
        ) : (
          <Stack spacing={1}>
            {info.recentCycles.map((cycle) => (
              <Box
                key={cycle.cycleNumber}
                sx={{
                  px: 1.5,
                  py: 1,
                  borderRadius: '6px',
                  backgroundColor: DESIGN_TOKENS.colors.bgElevated,
                  border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 1,
                }}
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <Chip
                    size="small"
                    label={`Cycle #${cycle.cycleNumber}`}
                    color={cycle.status === 'LIVE' ? 'primary' : 'default'}
                  />
                  <Typography variant="body2" fontWeight={600}>
                    {cycle.resultDescription ??
                      (cycle.status === 'LIVE' ? 'Match in progress' : cycle.status)}
                  </Typography>
                </Stack>
                {cycle.endedAt && (
                  <Typography variant="caption" color="text.secondary">
                    Ended {new Date(cycle.endedAt).toLocaleString()}
                  </Typography>
                )}
              </Box>
            ))}
          </Stack>
        )}
      </SectionCard>
    </Stack>
  );
}
