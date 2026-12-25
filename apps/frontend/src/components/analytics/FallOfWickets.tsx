import { Box, Chip, Stack, Typography } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

export interface FallOfWicketItem {
  wicketNumber: number;
  score: number;
  overs: string;
  seq: number;
  dismissedPlayerId: string;
  dismissedPlayerName: string;
  wicketType: string;
}

interface FallOfWicketsProps {
  fallOfWickets: FallOfWicketItem[];
}

export function FallOfWickets({ fallOfWickets }: FallOfWicketsProps) {
  return (
    <SectionCard title="Fall of Wickets">
      {fallOfWickets.length === 0 ? (
        <EmptyState
          title="No wickets fallen"
          description="Wicket milestones will appear here when wickets fall."
        />
      ) : (
        <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap>
          {fallOfWickets.map((fow) => (
            <Box
              key={`${fow.seq}-${fow.wicketNumber}`}
              sx={{
                px: 1.5,
                py: 1,
                borderRadius: '6px',
                backgroundColor: DESIGN_TOKENS.colors.bgElevated,
                border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
                minWidth: { xs: 'calc(50% - 6px)', sm: 175 },
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                <Chip
                  size="small"
                  label={`${fow.wicketNumber}-${fow.score}`}
                  sx={{
                    height: 22,
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    backgroundColor: 'rgba(239, 68, 68, 0.16)',
                    color: DESIGN_TOKENS.colors.wicket,
                  }}
                />
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {fow.overs} ov
                </Typography>
              </Stack>
              <Typography variant="body2" fontWeight={600} noWrap sx={{ mt: 0.6 }}>
                {fow.dismissedPlayerName}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {fow.wicketType.toLowerCase().replace(/_/g, ' ')}
              </Typography>
            </Box>
          ))}
        </Stack>
      )}
    </SectionCard>
  );
}
