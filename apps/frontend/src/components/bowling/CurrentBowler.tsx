import {
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type { LiveBowlerSummary } from '../../services/matchApi';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { calculateFormattedEconomy } from '../../utils/cricketFormatters';
import { CricketBallSymbol } from '../common/CricketRoleSymbols';
import { EmptyState } from '../common/EmptyState';
import { PlayerAvatar } from '../common/PlayerAvatar';
import { SectionCard } from '../common/SectionCard';

interface CurrentBowlerProps {
  bowler: { id?: string; name: string; shortName?: string } | null;
  bowlerStats: LiveBowlerSummary | null;
  ballsPerOver?: number;
}

export function CurrentBowler({ bowler, bowlerStats, ballsPerOver = 6 }: CurrentBowlerProps) {
  return (
    <SectionCard
      title="Current Bowler"
      action={
        bowlerStats && (bowlerStats.wides > 0 || bowlerStats.noBalls > 0) ? (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontVariantNumeric: 'tabular-nums' }}
          >
            Wd: {bowlerStats.wides} · Nb: {bowlerStats.noBalls}
          </Typography>
        ) : undefined
      }
    >
      {!bowler ? (
        <EmptyState
          title="No active bowler"
          description="Bowling figures will appear once the current over begins."
        />
      ) : (
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small" aria-label="Current bowler">
            <TableHead>
              <TableRow>
                <TableCell sx={{ color: 'text.secondary', fontWeight: 700, pl: 0 }}>
                  BOWLER
                </TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                  O
                </TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                  M
                </TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                  R
                </TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                  W
                </TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700, pr: 0 }}>
                  ECON
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow sx={{ '&:last-child td': { borderBottom: 0 } }}>
                <TableCell sx={{ pl: 0, maxWidth: 200 }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <PlayerAvatar name={bowler.name} size={26} />
                    <Stack direction="row" spacing={0.65} alignItems="center" sx={{ minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={700} noWrap>
                        {bowler.name}
                      </Typography>
                      <CricketBallSymbol size={14} label="Bowling" />
                    </Stack>
                  </Stack>
                </TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {bowlerStats ? bowlerStats.overs : '—'}
                </TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {bowlerStats ? bowlerStats.maidens : '—'}
                </TableCell>
                <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {bowlerStats ? bowlerStats.runsConceded : '—'}
                </TableCell>
                <TableCell
                  align="right"
                  sx={{
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    color:
                      bowlerStats && bowlerStats.wickets > 0
                        ? DESIGN_TOKENS.colors.wicket
                        : 'text.primary',
                  }}
                >
                  {bowlerStats ? bowlerStats.wickets : '—'}
                </TableCell>
                <TableCell
                  align="right"
                  sx={{ pr: 0, fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}
                >
                  {bowlerStats
                    ? calculateFormattedEconomy(
                        bowlerStats.runsConceded,
                        bowlerStats.legalBalls,
                        ballsPerOver,
                      )
                    : '—'}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </SectionCard>
  );
}
