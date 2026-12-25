import {
  Box,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import type { ScorecardBowlerLine } from '../../services/matchApi';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { calculateFormattedEconomy } from '../../utils/cricketFormatters';
import { CricketBallSymbol } from '../common/CricketRoleSymbols';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

interface BowlingScorecardProps {
  title?: string;
  bowling: ScorecardBowlerLine[];
  activeBowlerId?: string | null;
}

export function BowlingScorecard({
  title = 'Bowling',
  bowling,
  activeBowlerId = null,
}: BowlingScorecardProps) {
  return (
    <SectionCard title={title}>
      {bowling.length === 0 ? (
        <EmptyState
          title="No overs bowled yet"
          description="Bowling figures will appear as deliveries are recorded."
        />
      ) : (
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small" aria-label={`${title} scorecard`}>
            <Box
              component="caption"
              sx={{
                captionSide: 'top',
                textAlign: 'left',
                py: 0.5,
                fontSize: '0.75rem',
                color: 'text.secondary',
              }}
            >
              Bowling figures
            </Box>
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
                <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                  ECON
                </TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                  WD
                </TableCell>
                <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700, pr: 0 }}>
                  NB
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {bowling.map((row) => (
                <TableRow key={row.playerId} sx={{ '&:last-child td': { borderBottom: 0 } }}>
                  <TableCell sx={{ pl: 0, fontWeight: 600, minWidth: 130 }}>
                    <Stack direction="row" spacing={0.65} alignItems="center">
                      <span>{row.name}</span>
                      {activeBowlerId === row.playerId && (
                        <CricketBallSymbol size={13} label="Bowling" />
                      )}
                    </Stack>
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {row.overs}
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {row.maidens}
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {row.runsConceded}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      color: row.wickets > 0 ? DESIGN_TOKENS.colors.wicket : 'text.primary',
                    }}
                  >
                    {row.wickets}
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {calculateFormattedEconomy(row.runsConceded, row.legalBalls)}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{ fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}
                  >
                    {row.wides}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{ pr: 0, fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}
                  >
                    {row.noBalls}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </SectionCard>
  );
}
