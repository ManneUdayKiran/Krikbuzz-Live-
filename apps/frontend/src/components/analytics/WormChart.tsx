import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MatchAnalyticsInnings } from '../../services/matchApi';
import { DESIGN_TOKENS, resolveAccessibleTeamColor } from '../../theme/tokens';
import { transformWormComparisonSeries } from '../../utils/chartTransformers';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

interface WormChartProps {
  innings: MatchAnalyticsInnings[];
}

export function WormChart({ innings }: WormChartProps) {
  const [showTable, setShowTable] = useState(false);
  const data = useMemo(() => transformWormComparisonSeries(innings), [innings]);

  const inn1 = innings.find((i) => i.inningsNumber === 1);
  const inn2 = innings.find((i) => i.inningsNumber === 2 && i.worm.length > 1);

  const color1 = resolveAccessibleTeamColor(inn1?.primaryColor, DESIGN_TOKENS.colors.secondaryMain);
  const color2 = resolveAccessibleTeamColor(inn2?.primaryColor, DESIGN_TOKENS.colors.primaryMain);

  return (
    <SectionCard
      title="Cumulative Score Progression (Worm)"
      subtitle="Completed over boundaries & active progression including extras"
      action={
        data.length > 0 ? (
          <Button size="small" variant="text" onClick={() => setShowTable((s) => !s)}>
            {showTable ? 'Show Chart' : 'Data Table'}
          </Button>
        ) : undefined
      }
    >
      {data.length <= 1 ? (
        <EmptyState
          title="Progression chart awaiting overs"
          description="Cumulative innings curves will plot as overs progress."
        />
      ) : showTable ? (
        <TableContainer sx={{ overflowX: 'auto', maxHeight: 280 }}>
          <Table size="small" aria-label="Worm cumulative runs table">
            <TableHead>
              <TableRow>
                <TableCell>Over</TableCell>
                {inn1 && <TableCell align="right">{inn1.teamShortName}</TableCell>}
                {inn2 && <TableCell align="right">{inn2.teamShortName}</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {data.map((row) => (
                <TableRow key={row.overNumber}>
                  <TableCell>{row.overNumber}</TableCell>
                  {inn1 && (
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {row.innings1Score !== null
                        ? `${row.innings1Score}/${row.innings1Wickets}`
                        : '—'}
                    </TableCell>
                  )}
                  {inn2 && (
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {row.innings2Score !== null
                        ? `${row.innings2Score}/${row.innings2Wickets}`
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
            <LineChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
              <XAxis
                dataKey="overNumber"
                stroke={DESIGN_TOKENS.colors.textSecondary}
                fontSize={12}
              />
              <YAxis stroke={DESIGN_TOKENS.colors.textSecondary} fontSize={12} />
              <Tooltip
                contentStyle={{
                  backgroundColor: DESIGN_TOKENS.colors.bgElevated,
                  border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
                  borderRadius: 6,
                }}
                labelFormatter={(label) => `After Over ${String(label)}`}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {inn1 && (
                <Line
                  type="monotone"
                  dataKey="innings1Score"
                  name={`${inn1.teamName} (1st)`}
                  stroke={color1}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}
              {inn2 && (
                <Line
                  type="monotone"
                  dataKey="innings2Score"
                  name={`${inn2.teamName} (2nd)`}
                  stroke={color2}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </Box>
      )}
    </SectionCard>
  );
}
