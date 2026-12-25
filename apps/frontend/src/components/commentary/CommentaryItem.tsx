import { Box, Stack, Typography } from '@mui/material';
import type { BallEvent } from '@krikbuzz/shared';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { formatFactualDeliveryText } from '../../utils/deliveryPresentation';
import { DeliveryBadge } from '../scoreboard/DeliveryBadge';
import { CommentaryStatus } from './CommentaryStatus';

interface CommentaryItemProps {
  ball: BallEvent;
  showOverSeparator?: boolean;
  overRuns?: number;
  overWickets?: number;
}

export function CommentaryItem({
  ball,
  showOverSeparator = false,
  overRuns,
  overWickets,
}: CommentaryItemProps) {
  const text = ball.commentary ?? formatFactualDeliveryText(ball);

  return (
    <Box
      sx={{
        borderBottom: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
        '&:last-of-type': { borderBottom: 'none' },
      }}
    >
      {showOverSeparator && (
        <Box
          sx={{
            px: 1.5,
            py: 0.65,
            my: 1,
            borderRadius: '5px',
            backgroundColor: DESIGN_TOKENS.colors.bgElevated,
            border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              fontWeight: 800,
              letterSpacing: '0.06em',
              color: DESIGN_TOKENS.colors.secondaryMain,
            }}
          >
            END OF OVER {ball.over}
          </Typography>
          <Typography
            variant="caption"
            sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: 'text.primary' }}
          >
            {overRuns !== undefined ? `${overRuns} runs` : ''}
            {overWickets !== undefined
              ? ` • ${overWickets} wicket${overWickets === 1 ? '' : 's'} • `
              : ''}
            {ball.score.runs}/{ball.score.wickets}
          </Typography>
        </Box>
      )}

      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ py: 1.25 }}>
        <Typography
          variant="body2"
          fontWeight={700}
          sx={{
            width: 38,
            flexShrink: 0,
            fontVariantNumeric: 'tabular-nums',
            color: DESIGN_TOKENS.colors.textPrimary,
          }}
        >
          {ball.displayBall}
        </Typography>

        <DeliveryBadge delivery={ball} size="sm" shape="square" />

        <Stack spacing={0.25} sx={{ minWidth: 0, flexGrow: 1 }}>
          <Typography
            variant="body2"
            sx={{ color: DESIGN_TOKENS.colors.textPrimary, lineHeight: 1.45 }}
          >
            {text}
          </Typography>

          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
              {ball.bowler} to {ball.batsman} · {ball.score.runs}/{ball.score.wickets}
            </Typography>
            <CommentaryStatus
              status={ball.commentaryStatus}
              source={ball.commentarySource}
              model={ball.commentaryModel}
              hasCommentary={Boolean(ball.commentary)}
            />
          </Stack>
        </Stack>
      </Stack>
    </Box>
  );
}
