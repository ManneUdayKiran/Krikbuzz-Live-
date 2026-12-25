import { Box, Stack, Typography } from '@mui/material';
import type { PartnershipWidgetState } from '../../stores/matchStore';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

interface PartnershipCardProps {
  partnership: PartnershipWidgetState | null;
}

export function PartnershipCard({ partnership }: PartnershipCardProps) {
  if (!partnership) {
    return (
      <SectionCard title="Current Partnership">
        <EmptyState
          title="No active partnership"
          description="Partnership contributions will appear once batting begins."
        />
      </SectionCard>
    );
  }

  const b1Runs = Math.max(0, partnership.batter1Runs ?? 0);
  const b2Runs = Math.max(0, partnership.batter2Runs ?? 0);
  const extras = Math.max(0, partnership.extras ?? 0);
  const totalDenominator = Math.max(1, b1Runs + b2Runs + extras);

  const b1Pct = (b1Runs / totalDenominator) * 100;
  const extrasPct = (extras / totalDenominator) * 100;
  const b2Pct = (b2Runs / totalDenominator) * 100;

  return (
    <SectionCard
      title="Partnership"
      action={
        <Typography
          variant="subtitle2"
          fontWeight={700}
          sx={{ fontVariantNumeric: 'tabular-nums', color: DESIGN_TOKENS.colors.primaryLight }}
        >
          {partnership.runs} runs ({partnership.balls}b)
        </Typography>
      }
    >
      <Stack spacing={1.25}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Typography variant="body2" fontWeight={600} noWrap>
            {partnership.batter1Name ?? 'Batter 1'}{' '}
            <Box
              component="span"
              sx={{ color: DESIGN_TOKENS.colors.primaryLight, fontVariantNumeric: 'tabular-nums' }}
            >
              ({b1Runs})
            </Box>
          </Typography>
          <Typography variant="body2" fontWeight={600} noWrap sx={{ textAlign: 'right' }}>
            {partnership.batter2Name ?? 'Batter 2'}{' '}
            <Box
              component="span"
              sx={{ color: DESIGN_TOKENS.colors.secondaryMain, fontVariantNumeric: 'tabular-nums' }}
            >
              ({b2Runs})
            </Box>
          </Typography>
        </Stack>

        <Box
          role="img"
          aria-label={`Partnership contribution: ${partnership.batter1Name ?? 'Batter 1'} ${b1Runs}, Extras ${extras}, ${partnership.batter2Name ?? 'Batter 2'} ${b2Runs}`}
          sx={{
            height: 10,
            borderRadius: '999px',
            overflow: 'hidden',
            display: 'flex',
            backgroundColor: DESIGN_TOKENS.colors.bgDefault,
            border: `1px solid ${DESIGN_TOKENS.colors.borderSubtle}`,
          }}
        >
          {b1Runs > 0 && (
            <Box
              sx={{
                width: `${b1Pct}%`,
                backgroundColor: DESIGN_TOKENS.colors.primaryMain,
                transition: 'width 240ms ease',
              }}
            />
          )}
          {extras > 0 && (
            <Box
              sx={{
                width: `${extrasPct}%`,
                backgroundColor: DESIGN_TOKENS.colors.warning,
                transition: 'width 240ms ease',
              }}
            />
          )}
          {b2Runs > 0 && (
            <Box
              sx={{
                width: `${b2Pct}%`,
                backgroundColor: DESIGN_TOKENS.colors.secondaryMain,
                transition: 'width 240ms ease',
              }}
            />
          )}
        </Box>

        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontVariantNumeric: 'tabular-nums' }}
          >
            Extras: {extras}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontVariantNumeric: 'tabular-nums' }}
          >
            Total: {partnership.runs}
          </Typography>
        </Stack>
      </Stack>
    </SectionCard>
  );
}
