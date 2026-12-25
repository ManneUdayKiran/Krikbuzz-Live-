import { Box, Divider, Stack, Typography } from '@mui/material';
import type { BallEvent } from '@krikbuzz/shared';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { DeliveryBadge } from './DeliveryBadge';

interface LastSixBallsProps {
  recentDeliveries: BallEvent[];
  currentOverDeliveries?: BallEvent[];
  currentOverNumber?: number | null;
  ballsPerOver?: number;
  freeHitPending?: boolean;
}

export function LastSixBalls({ recentDeliveries, freeHitPending = false }: LastSixBallsProps) {
  const lastSix = recentDeliveries.slice(-6);
  const latestSeq = lastSix[lastSix.length - 1]?.seq;

  return (
    <Stack spacing={1.25}>
      {freeHitPending && (
        <Box
          role="status"
          sx={{
            px: 1.5,
            py: 0.65,
            borderRadius: '6px',
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: `1px solid ${DESIGN_TOKENS.colors.warning}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Typography
            variant="caption"
            sx={{ color: DESIGN_TOKENS.colors.warning, fontWeight: 800, letterSpacing: '0.06em' }}
          >
            FREE HIT ACTIVE
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Only run-out dismissal possible
          </Typography>
        </Box>
      )}

      <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" useFlexGap>
        <Typography
          variant="subtitle2"
          sx={{
            color: DESIGN_TOKENS.colors.textPrimary,
            fontWeight: 700,
            whiteSpace: 'nowrap',
          }}
        >
          Last 6 balls
        </Typography>

        <Divider
          orientation="vertical"
          flexItem
          sx={{ borderColor: DESIGN_TOKENS.colors.borderDefault, my: 0.4 }}
        />

        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          {lastSix.length === 0 ? (
            <Typography variant="caption" color="text.secondary">
              No deliveries bowled yet
            </Typography>
          ) : (
            lastSix.map((ball) => (
              <DeliveryBadge
                key={`${ball.matchId}-${ball.seq}`}
                delivery={ball}
                isLatest={ball.seq === latestSeq}
                size="md"
                shape="circle"
              />
            ))
          )}
        </Stack>
      </Stack>
    </Stack>
  );
}
