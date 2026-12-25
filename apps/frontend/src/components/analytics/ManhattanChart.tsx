import { useMemo, useState } from 'react';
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
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MatchAnalyticsInnings } from '../../services/matchApi';
import { DESIGN_TOKENS, resolveAccessibleTeamColor } from '../../theme/tokens';
import { transformManhattanSeries } from '../../utils/chartTransformers';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

interface ManhattanChartProps {
  innings: MatchAnalyticsInnings[];
}

export function ManhattanChart({ innings }: ManhattanChartProps) {
  const hasSecond = innings.some((i) => i.inningsNumber === 2 && i.manhattan.length > 0);
  const [view, setView] = useState<'both' | 1 | 2>(hasSecond ? 'both' : 1);
  const [showTable, setShowTable] = useState(false);

  const data = useMemo(() => transformManhattanSeries(innings, view), [innings, view]);
  const inn1 = innings.find((i) => i.inningsNumber === 1);
  const inn2 = innings.find((i) => i.inningsNumber === 2);

  const color1 = resolveAccessibleTeamColor(inn1?.primaryColor, DESIGN_TOKENS.colors.secondaryMain);
  const color2 = resolveAccessibleTeamColor(inn2?.primaryColor, DESIGN_TOKENS.colors.primaryMain);

  return (
    <SectionCard
      title="Runs Per Over (Manhattan)"
      subtitle="Runs scored per over with active over & wicket highlights"
      action={
        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
          {hasSecond && (
            <>
              <Chip
                size="small"
                clickable
                label="Both"
                aria-pressed={view === 'both'}
                onClick={() => setView('both')}
                color={view === 'both' ? 'primary' : 'default'}
              />
              <Chip
                size="small"
                clickable
                label={inn1?.teamShortName ?? 'Inn 1'}
                aria-pressed={view === 1}
                onClick={() => setView(1)}
                color={view === 1 ? 'primary' : 'default'}
              />
              <Chip
                size="small"
                clickable
                label={inn2?.teamShortName ?? 'Inn 2'}
                aria-pressed={view === 2}
                onClick={() => setView(2)}
                color={view === 2 ? 'primary' : 'default'}
              />
            </>
          )}
          <Button size="small" variant="text" onClick={() => setShowTable((s) => !s)}>
            {showTable ? 'Show Chart' : 'Data Table'}
          </Button>
        </Stack>
      }
    >
      {data.length === 0 ? (
        <EmptyState
          title="No over analytics yet"
          description="Over-by-over run bars will appear once deliveries are recorded."
        />
      ) : showTable ? (
        <TableContainer sx={{ overflowX: 'auto', maxHeight: 300 }}>
          <Table size="small" aria-label="Manhattan runs per over table">
            <TableHead>
              <TableRow>
                <TableCell>Over</TableCell>
                {(view === 'both' || view === 1) && (
                  <TableCell align="right">{inn1?.teamShortName ?? 'Inn 1'}</TableCell>
                )}
                {(view === 'both' || view === 2) && hasSecond && (
                  <TableCell align="right">{inn2?.teamShortName ?? 'Inn 2'}</TableCell>
                )}
              </TableRow>
            </TableHead>
            <TableBody>
              {data.map((row) => (
                <TableRow key={row.overNumber}>
                  <TableCell>Over {row.overNumber}</TableCell>
                  {(view === 'both' || view === 1) && (
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {row.innings1Runs !== null
                        ? `${row.innings1Runs} (${row.innings1Wickets}W)`
                        : '—'}
                    </TableCell>
                  )}
                  {(view === 'both' || view === 2) && hasSecond && (
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {row.innings2Runs !== null
                        ? `${row.innings2Runs} (${row.innings2Wickets}W)`
                        : '—'}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <Box sx={{ width: '100%', height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 10, right: 8, left: -16, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis
                dataKey="overNumber"
                stroke={DESIGN_TOKENS.colors.textSecondary}
                fontSize={12}
              />
              <YAxis
                stroke={DESIGN_TOKENS.colors.textSecondary}
                fontSize={12}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: DESIGN_TOKENS.colors.bgElevated,
                  border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
                  borderRadius: 6,
                }}
                formatter={(value, name) => [`${String(value)} runs`, String(name)]}
                labelFormatter={(label) => {
                  const item = data.find((d) => d.overNumber === Number(label));
                  if (!item) return `Over ${String(label)}`;
                  const parts = [`Over ${item.overNumber}`];
                  if (item.innings1Runs !== null && (view === 'both' || view === 1)) {
                    parts.push(
                      `${inn1?.teamShortName ?? 'Inn 1'}: ${item.innings1Runs}/${item.innings1Wickets}W${item.innings1Bowler ? ` (${item.innings1Bowler})` : ''}`,
                    );
                  }
                  if (item.innings2Runs !== null && (view === 'both' || view === 2)) {
                    parts.push(
                      `${inn2?.teamShortName ?? 'Inn 2'}: ${item.innings2Runs}/${item.innings2Wickets}W${item.innings2Bowler ? ` (${item.innings2Bowler})` : ''}`,
                    );
                  }
                  return parts.join(' · ');
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {(view === 'both' || view === 1) && (
                <Bar
                  dataKey="innings1Runs"
                  name={inn1?.teamName ?? '1st Innings'}
                  fill={color1}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                >
                  {data.map((entry) => (
                    <Cell
                      key={`inn1-${entry.overNumber}`}
                      fill={entry.innings1Wickets > 0 ? DESIGN_TOKENS.colors.wicket : color1}
                      fillOpacity={entry.innings1Partial ? 0.65 : 1}
                    />
                  ))}
                </Bar>
              )}
              {(view === 'both' || view === 2) && hasSecond && (
                <Bar
                  dataKey="innings2Runs"
                  name={inn2?.teamName ?? '2nd Innings'}
                  fill={color2}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                >
                  {data.map((entry) => (
                    <Cell
                      key={`inn2-${entry.overNumber}`}
                      fill={entry.innings2Wickets > 0 ? DESIGN_TOKENS.colors.boundarySix : color2}
                      fillOpacity={entry.innings2Partial ? 0.65 : 1}
                    />
                  ))}
                </Bar>
              )}
            </BarChart>
          </ResponsiveContainer>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
            Bars highlighted in red indicate overs in which wickets fell.
          </Typography>
        </Box>
      )}
    </SectionCard>
  );
}
