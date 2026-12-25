import { useState } from 'react';
import { Box, Chip, Grid2, Stack, Typography } from '@mui/material';
import type { MatchRosterPlayer, MatchTeamSummary } from '../../services/matchApi';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { formatPlayerRoleLabel } from '../../utils/cricketFormatters';
import { CricketBallSymbol, CricketBatSymbol } from '../common/CricketRoleSymbols';
import { EmptyState } from '../common/EmptyState';
import { PlayerAvatar } from '../common/PlayerAvatar';
import { SectionCard } from '../common/SectionCard';
import { TeamBadge } from '../common/TeamBadge';

interface PlayingXIProps {
  teamA: MatchTeamSummary & { players: MatchRosterPlayer[] };
  teamB: MatchTeamSummary & { players: MatchRosterPlayer[] };
}

function TeamRosterColumn({ team }: { team: MatchTeamSummary & { players: MatchRosterPlayer[] } }) {
  return (
    <SectionCard
      title={`${team.name} Playing XI`}
      action={<TeamBadge shortName={team.shortName} primaryColor={team.primaryColor} size="sm" />}
    >
      {team.players.length === 0 ? (
        <EmptyState
          title="Playing XI unavailable"
          description="Squad lineup for this match cycle has not been assigned."
        />
      ) : (
        <Stack spacing={1}>
          {team.players.map((p) => (
            <Box
              key={p.playerId}
              sx={{
                px: 1.25,
                py: 1,
                borderRadius: '6px',
                backgroundColor:
                  p.isCurrentStriker || p.isCurrentNonStriker || p.isCurrentBowler
                    ? 'rgba(34, 197, 94, 0.1)'
                    : DESIGN_TOKENS.colors.bgElevated,
                border: `1px solid ${
                  p.isCurrentStriker || p.isCurrentNonStriker || p.isCurrentBowler
                    ? `${DESIGN_TOKENS.colors.primaryMain}66`
                    : DESIGN_TOKENS.colors.borderSubtle
                }`,
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                  <Typography
                    variant="caption"
                    sx={{ width: 18, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
                  >
                    {p.battingPosition}.
                  </Typography>
                  <PlayerAvatar
                    name={p.name}
                    highlight={p.isCurrentStriker || p.isCurrentBowler}
                    size={26}
                  />
                  <Box sx={{ minWidth: 0 }}>
                    <Stack direction="row" spacing={0.6} alignItems="center">
                      <Typography variant="body2" fontWeight={600} noWrap>
                        {p.name}
                        {p.isCaptain ? ' (C)' : ''}
                        {p.isWicketKeeper ? ' (WK)' : ''}
                      </Typography>
                      {p.isCurrentStriker && <CricketBatSymbol size={14} label="Batting" />}
                      {p.isCurrentBowler && <CricketBallSymbol size={13} label="Bowling" />}
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {formatPlayerRoleLabel(p.role)}
                    </Typography>
                  </Box>
                </Stack>

                <Stack direction="row" spacing={0.5}>
                  {p.isCurrentStriker && (
                    <Chip
                      size="small"
                      label="Batting *"
                      color="primary"
                      sx={{ height: 20, fontSize: '0.68rem' }}
                    />
                  )}
                  {p.isCurrentNonStriker && (
                    <Chip
                      size="small"
                      label="Non-striker"
                      sx={{ height: 20, fontSize: '0.68rem' }}
                    />
                  )}
                  {p.isCurrentBowler && (
                    <Chip
                      size="small"
                      label="Bowling"
                      color="secondary"
                      sx={{ height: 20, fontSize: '0.68rem' }}
                    />
                  )}
                </Stack>
              </Stack>
            </Box>
          ))}
        </Stack>
      )}
    </SectionCard>
  );
}

export function PlayingXI({ teamA, teamB }: PlayingXIProps) {
  const [mobileTeam, setMobileTeam] = useState<'A' | 'B'>('A');

  return (
    <Box>
      <Stack
        direction="row"
        spacing={1}
        sx={{ display: { xs: 'flex', md: 'none' }, mb: 1.5 }}
        role="group"
        aria-label="Select team playing XI"
      >
        <Chip
          clickable
          label={`${teamA.shortName} (${teamA.players.length})`}
          aria-pressed={mobileTeam === 'A'}
          color={mobileTeam === 'A' ? 'primary' : 'default'}
          onClick={() => setMobileTeam('A')}
        />
        <Chip
          clickable
          label={`${teamB.shortName} (${teamB.players.length})`}
          aria-pressed={mobileTeam === 'B'}
          color={mobileTeam === 'B' ? 'primary' : 'default'}
          onClick={() => setMobileTeam('B')}
        />
      </Stack>

      <Box sx={{ display: { xs: 'block', md: 'none' } }}>
        {mobileTeam === 'A' ? <TeamRosterColumn team={teamA} /> : <TeamRosterColumn team={teamB} />}
      </Box>

      <Grid2 container spacing={2} sx={{ display: { xs: 'none', md: 'flex' } }}>
        <Grid2 size={{ md: 6 }}>
          <TeamRosterColumn team={teamA} />
        </Grid2>
        <Grid2 size={{ md: 6 }}>
          <TeamRosterColumn team={teamB} />
        </Grid2>
      </Grid2>
    </Box>
  );
}
