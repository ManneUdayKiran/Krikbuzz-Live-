import { Box, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import type { InningsSummaryDto } from '@krikbuzz/shared';
import { Sparkles } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { SummaryHighlight } from './SummaryHighlight';

interface InningsSummaryCardProps {
  summary: InningsSummaryDto;
  compact?: boolean;
}

export function InningsSummaryCard({ summary, compact = false }: InningsSummaryCardProps) {
  const isAi = summary.source === 'ai' && summary.status === 'COMPLETED';
  const highlights = summary.highlights.slice(0, 3);

  return (
    <Card
      elevation={0}
      aria-label={`${summary.team} Innings ${summary.innings} Summary`}
      sx={{
        borderRadius: '8px',
        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
        border: `1px solid ${
          isAi ? `${DESIGN_TOKENS.colors.primaryMain}44` : DESIGN_TOKENS.colors.borderDefault
        }`,
      }}
    >
      <CardContent sx={{ p: compact ? 1.75 : 2.25 }}>
        <Stack spacing={1.5}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="flex-start"
            spacing={1}
            flexWrap="wrap"
            useFlexGap
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <Box
                aria-hidden="true"
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: '5px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(34, 197, 94, 0.14)',
                  color: DESIGN_TOKENS.colors.primaryLight,
                }}
              >
                <Sparkles size={15} />
              </Box>
              <Box>
                <Typography variant="subtitle2" fontWeight={700} color="text.primary">
                  Innings Summary · Inn {summary.innings}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {summary.team} {summary.score.runs}/{summary.score.wickets} ({summary.score.overs}{' '}
                  ov) · Cycle #{summary.cycle}
                </Typography>
              </Box>
            </Stack>

            <Chip
              size="small"
              label={isAi ? 'AI-generated' : 'Match summary (fallback)'}
              sx={{
                height: 22,
                fontSize: '0.7rem',
                fontWeight: 600,
                backgroundColor: isAi ? 'rgba(34, 197, 94, 0.14)' : 'rgba(148, 163, 184, 0.14)',
                color: isAi
                  ? DESIGN_TOKENS.colors.primaryLight
                  : DESIGN_TOKENS.colors.textSecondary,
              }}
            />
          </Stack>

          {summary.summary && (
            <Typography
              variant="body2"
              sx={{
                color: DESIGN_TOKENS.colors.textPrimary,
                lineHeight: 1.55,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {summary.summary}
            </Typography>
          )}

          {highlights.length > 0 && (
            <Stack spacing={0.75}>
              <Typography
                variant="caption"
                sx={{
                  color: DESIGN_TOKENS.colors.textSecondary,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                }}
              >
                Key Highlights
              </Typography>
              {highlights.map((text, idx) => (
                <SummaryHighlight key={`${summary.inningsId}-h-${idx}`} index={idx} text={text} />
              ))}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
