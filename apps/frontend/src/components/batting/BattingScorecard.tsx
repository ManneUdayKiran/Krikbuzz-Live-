import {
  Box,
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
import type { ScorecardBatterLine } from '../../services/matchApi';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { calculateFormattedStrikeRate } from '../../utils/cricketFormatters';
import { CricketBatSymbol } from '../common/CricketRoleSymbols';
import { EmptyState } from '../common/EmptyState';
import { PlayerAvatar } from '../common/PlayerAvatar';
import { SectionCard } from '../common/SectionCard';

interface BattingScorecardProps {
  teamName: string;
  batting: ScorecardBatterLine[];
  didNotBat?: Array<{ playerId: string; name: string; shortName: string }>;
  extras: { wides: number; noBalls: number; byes: number; legByes: number; total: number };
  totalRuns: number;
  wickets: number;
  overs: string;
  runRate: number;
}

export function BattingScorecard({
  teamName,
  batting,
  didNotBat = [],
  extras,
  totalRuns,
  wickets,
  overs,
  runRate,
}: BattingScorecardProps) {
  return (
    <SectionCard
      title={`${teamName} Batting`}
      action={
        <Typography
          variant="subtitle2"
          fontWeight={700}
          sx={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {totalRuns}/{wickets} ({overs} ov · RR {runRate.toFixed(2)})
        </Typography>
      }
    >
      {batting.length === 0 ? (
        <EmptyState
          title="Batting card awaiting first delivery"
          description="Batter statistics will appear once the innings starts."
        />
      ) : (
        <Stack spacing={2}>
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" aria-label={`${teamName} batting scorecard`}>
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
                {teamName} innings batting figures
              </Box>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ color: 'text.secondary', fontWeight: 700, pl: 0 }}>
                    BATTER
                  </TableCell>
                  <TableCell
                    sx={{
                      color: 'text.secondary',
                      fontWeight: 700,
                      display: { xs: 'none', sm: 'table-cell' },
                    }}
                  >
                    DISMISSAL
                  </TableCell>
                  <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    R
                  </TableCell>
                  <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    B
                  </TableCell>
                  <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    4s
                  </TableCell>
                  <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    6s
                  </TableCell>
                  <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 700, pr: 0 }}>
                    SR
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {batting.map((row) => {
                  const statusText = row.isDismissed
                    ? (row.dismissalDescription ?? 'out')
                    : row.isStriker || row.isNonStriker
                      ? 'not out'
                      : 'not out';
                  return (
                    <TableRow key={row.playerId}>
                      <TableCell sx={{ pl: 0, minWidth: 145 }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <PlayerAvatar
                            name={row.name}
                            highlight={row.isStriker || row.isNonStriker}
                            size={24}
                          />
                          <Box sx={{ minWidth: 0 }}>
                            <Stack
                              direction="row"
                              spacing={0.6}
                              alignItems="center"
                              sx={{ minWidth: 0 }}
                            >
                              <Typography
                                variant="body2"
                                fontWeight={row.isStriker ? 700 : 600}
                                noWrap
                              >
                                {row.name}
                                {row.isStriker ? ' *' : ''}
                              </Typography>
                              {row.isStriker && <CricketBatSymbol size={14} label="Batting" />}
                            </Stack>
                            <Typography
                              variant="caption"
                              sx={{
                                display: { xs: 'block', sm: 'none' },
                                color: row.isDismissed
                                  ? 'text.secondary'
                                  : DESIGN_TOKENS.colors.primaryLight,
                              }}
                            >
                              {statusText}
                            </Typography>
                          </Box>
                        </Stack>
                      </TableCell>
                      <TableCell
                        sx={{
                          display: { xs: 'none', sm: 'table-cell' },
                          color: row.isDismissed
                            ? 'text.secondary'
                            : DESIGN_TOKENS.colors.primaryLight,
                          fontSize: '0.8rem',
                        }}
                      >
                        {statusText}
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                      >
                        {row.runs}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {row.ballsFaced}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {row.fours}
                      </TableCell>
                      <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {row.sixes}
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ pr: 0, fontVariantNumeric: 'tabular-nums', color: 'text.secondary' }}
                      >
                        {calculateFormattedStrikeRate(row.runs, row.ballsFaced)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            spacing={1}
            sx={{
              p: 1.5,
              borderRadius: '6px',
              backgroundColor: DESIGN_TOKENS.colors.bgElevated,
              border: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              Extras:{' '}
              <Box
                component="strong"
                sx={{ color: 'text.primary', fontVariantNumeric: 'tabular-nums' }}
              >
                {extras.total}
              </Box>{' '}
              (wd {extras.wides}, nb {extras.noBalls}, b {extras.byes}, lb {extras.legByes})
            </Typography>
            <Typography
              variant="body2"
              fontWeight={700}
              sx={{ fontVariantNumeric: 'tabular-nums' }}
            >
              Total: {totalRuns}/{wickets} ({overs} Overs)
            </Typography>
          </Stack>

          {didNotBat.length > 0 && (
            <Box>
              <Typography
                variant="caption"
                fontWeight={700}
                color="text.secondary"
                sx={{ display: 'block', mb: 0.75 }}
              >
                DID NOT BAT
              </Typography>
              <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                {didNotBat.map((p) => (
                  <Chip
                    key={p.playerId}
                    size="small"
                    label={p.name}
                    sx={{ backgroundColor: DESIGN_TOKENS.colors.bgElevated }}
                  />
                ))}
              </Stack>
            </Box>
          )}
        </Stack>
      )}
    </SectionCard>
  );
}
