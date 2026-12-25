import { Box, CircularProgress, Stack, Typography } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';

export function AskLoadingState() {
  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        alignSelf: 'flex-start',
        px: 1.5,
        py: 1,
        borderRadius: '6px',
        backgroundColor: DESIGN_TOKENS.colors.bgElevated,
        border: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1}>
        <CircularProgress size={14} color="primary" />
        <Typography variant="caption" color="text.secondary">
          Checking verified match records...
        </Typography>
      </Stack>
    </Box>
  );
}
