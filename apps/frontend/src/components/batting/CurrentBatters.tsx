import {
  Box,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import type { LiveBatterSummary } from '../../services/matchApi';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { calculateFormattedStrikeRate } from '../../utils/cricketFormatters';
import { CricketBatSymbol } from '../common/CricketRoleSymbols';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

interface CurrentBattersProps {
  striker: { id?: string; name: string; shortName?: string } | null;
  nonStriker: { id?: string; name: string; shortName?: string } | null;
  strikerStats: LiveBatterSummary | null;
  nonStrikerStats: LiveBatterSummary | null;
  embedded?: boolean;
}

export function CurrentBatters({
  striker,
  nonStriker,
  strikerStats,
  nonStrikerStats,
  embedded = false,
}: CurrentBattersProps) {
  const rows: Array<{
    key: string;
    name: string;
    isStriker: boolean;
    stats: LiveBatterSummary | null;
  }> = [];

  if (striker) {
    rows.push({
      key: `striker-${striker.id ?? striker.name}`,
      name: striker.name,
      isStriker: true,
      stats: strikerStats,
    });
  }
  if (nonStriker && nonStriker.name !== striker?.name) {
    rows.push({
      key: `non-striker-${nonStriker.id ?? nonStriker.name}`,
      name: nonStriker.name,
      isStriker: false,
      stats: nonStrikerStats,
    });
  }

  const content =
    rows.length === 0 ? (
      <EmptyState
        title="Innings awaiting batters"
        description="Active batters will appear here as soon as the innings is underway."
      />
    ) : (
      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table size="small" aria-label="Current batters">
          <TableHead>
            <TableRow>
              <TableCell
                sx={{
                  color: DESIGN_TOKENS.colors.textSecondary,
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  pl: 0,
                  pr: { xs: 1, sm: 2 },
                  py: 1,
                }}
              >
                Batters
              </TableCell>
              <TableCell
                align="right"
                sx={{
                  color: DESIGN_TOKENS.colors.textSecondary,
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  px: { xs: 0.75, sm: 2 },
                  py: 1,
                }}
              >
                R
              </TableCell>
              <TableCell
                align="right"
                sx={{
                  color: DESIGN_TOKENS.colors.textSecondary,
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  px: { xs: 0.75, sm: 2 },
                  py: 1,
                }}
              >
                B
              </TableCell>
              <TableCell
                align="right"
                sx={{
                  color: DESIGN_TOKENS.colors.textSecondary,
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  px: { xs: 0.75, sm: 2 },
                  py: 1,
                }}
              >
                4s
              </TableCell>
              <TableCell
                align="right"
                sx={{
                  color: DESIGN_TOKENS.colors.textSecondary,
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  px: { xs: 0.75, sm: 2 },
                  py: 1,
                }}
              >
                6s
              </TableCell>
              <TableCell
                align="right"
                sx={{
                  color: DESIGN_TOKENS.colors.textSecondary,
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  pl: { xs: 0.75, sm: 2 },
                  pr: 0,
                  py: 1,
                }}
              >
                SR
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => {
              const s = row.stats;
              const srDisplay = s ? calculateFormattedStrikeRate(s.runs, s.ballsFaced) : '—';

              return (
                <TableRow key={row.key} sx={{ '&:last-child td': { borderBottom: 0 } }}>
                  <TableCell
                    sx={{ pl: 0, pr: { xs: 1, sm: 2 }, py: 1.35, maxWidth: { xs: 145, sm: 220 } }}
                  >
                    <Stack direction="row" spacing={0.6} alignItems="center" sx={{ minWidth: 0 }}>
                      <Typography
                        variant="body2"
                        fontWeight={row.isStriker ? 700 : 600}
                        noWrap
                        sx={{
                          color: DESIGN_TOKENS.colors.textPrimary,
                          fontSize: { xs: '0.875rem', sm: '0.94rem' },
                        }}
                      >
                        {row.name}
                        {row.isStriker && (
                          <Box
                            component="span"
                            aria-label="On strike"
                            sx={{ color: DESIGN_TOKENS.colors.primaryMain, ml: 0.6 }}
                          >
                            *
                          </Box>
                        )}
                      </Typography>
                      {row.isStriker && <CricketBatSymbol size={14} label="Batting" />}
                    </Stack>
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{
                      px: { xs: 0.75, sm: 2 },
                      py: 1.35,
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      color: DESIGN_TOKENS.colors.textPrimary,
                    }}
                  >
                    {s ? s.runs : '—'}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{ px: { xs: 0.75, sm: 2 }, py: 1.35, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {s ? s.ballsFaced : '—'}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{ px: { xs: 0.75, sm: 2 }, py: 1.35, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {s ? s.fours : '—'}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{ px: { xs: 0.75, sm: 2 }, py: 1.35, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {s ? s.sixes : '—'}
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{
                      pl: { xs: 0.75, sm: 2 },
                      py: 1.35,
                      pr: 0,
                      fontVariantNumeric: 'tabular-nums',
                      color: DESIGN_TOKENS.colors.textPrimary,
                    }}
                  >
                    {srDisplay}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    );

  if (embedded) {
    return content;
  }

  return <SectionCard title="Batters">{content}</SectionCard>;
}
