import { Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';

export function SummaryLoadingState({
  label = 'Generating innings summary...',
}: {
  label?: string;
}) {
  return (
    <Card
      elevation={0}
      role="status"
      aria-live="polite"
      sx={{
        borderRadius: '8px',
        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
        border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
      }}
    >
      <CardContent sx={{ p: 2 }}>
        <Stack spacing={1.25}>
          <Typography variant="caption" color="text.secondary" fontWeight={600}>
            {label}
          </Typography>
          <Skeleton variant="text" width="90%" height={22} />
          <Skeleton variant="rounded" height={42} sx={{ borderRadius: '6px' }} />
          <Skeleton variant="rounded" height={42} sx={{ borderRadius: '6px' }} />
          <Skeleton variant="rounded" height={42} sx={{ borderRadius: '6px' }} />
        </Stack>
      </CardContent>
    </Card>
  );
}
