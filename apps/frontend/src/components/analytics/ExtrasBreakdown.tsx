import { Box, Stack, Typography } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { EmptyState } from '../common/EmptyState';
import { SectionCard } from '../common/SectionCard';

interface ExtrasBreakdownProps {
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    total: number;
  };
}

export function ExtrasBreakdown({ extras }: ExtrasBreakdownProps) {
  const segments = [
    { label: 'Wides', value: extras.wides, color: DESIGN_TOKENS.colors.warning },
    { label: 'No-balls', value: extras.noBalls, color: DESIGN_TOKENS.colors.error },
    { label: 'Byes', value: extras.byes, color: DESIGN_TOKENS.colors.secondaryMain },
    { label: 'Leg-byes', value: extras.legByes, color: DESIGN_TOKENS.colors.boundarySix },
  ];

  return (
    <SectionCard
      title="Extras Breakdown"
      action={
        <Typography
          variant="subtitle2"
          fontWeight={700}
          sx={{ fontVariantNumeric: 'tabular-nums' }}
        >
          Total: {extras.total}
        </Typography>
      }
    >
      {extras.total === 0 ? (
        <EmptyState
          title="No extras recorded"
          description="No wides, no-balls, byes, or leg-byes conceded so far."
        />
      ) : (
        <Stack spacing={1.5}>
          <Box
            role="img"
            aria-label={`Extras breakdown: Wides ${extras.wides}, No-balls ${extras.noBalls}, Byes ${extras.byes}, Leg-byes ${extras.legByes}`}
            sx={{
              height: 12,
              borderRadius: '999px',
              overflow: 'hidden',
              display: 'flex',
              backgroundColor: DESIGN_TOKENS.colors.bgDefault,
            }}
          >
            {segments
              .filter((s) => s.value > 0)
              .map((s) => (
                <Box
                  key={s.label}
                  sx={{
                    width: `${(s.value / extras.total) * 100}%`,
                    backgroundColor: s.color,
                  }}
                />
              ))}
          </Box>

          <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
            {segments.map((s) => (
              <Stack key={s.label} direction="row" spacing={0.75} alignItems="center">
                <Box sx={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: s.color }} />
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {s.label}:{' '}
                  <strong style={{ color: DESIGN_TOKENS.colors.textPrimary }}>{s.value}</strong>
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Stack>
      )}
    </SectionCard>
  );
}
