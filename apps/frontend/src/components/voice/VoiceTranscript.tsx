import { Alert, Button, Stack, Typography } from '@mui/material';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface VoiceTranscriptProps {
  interimTranscript: string;
  finalTranscript: string;
  error: string | null;
  onClear?: () => void;
}

export function VoiceTranscript({
  interimTranscript,
  finalTranscript,
  error,
  onClear,
}: VoiceTranscriptProps) {
  if (error) {
    return (
      <Alert severity="warning" role="alert" sx={{ mb: 1, py: 0.4, borderRadius: '6px' }}>
        <Typography variant="caption">{error}</Typography>
      </Alert>
    );
  }

  if (interimTranscript) {
    return (
      <Typography
        variant="caption"
        role="status"
        aria-live="polite"
        sx={{
          display: 'block',
          mb: 0.75,
          px: 0.5,
          color: DESIGN_TOKENS.colors.textSecondary,
          fontStyle: 'italic',
        }}
      >
        Hearing: &ldquo;{interimTranscript}&rdquo;
      </Typography>
    );
  }

  if (finalTranscript) {
    return (
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ mb: 0.5, px: 0.5 }}
      >
        <Typography variant="caption" color="primary.light">
          Recognized transcript ready below — edit if needed, then send.
        </Typography>
        {onClear && (
          <Button size="small" color="inherit" onClick={onClear} sx={{ fontSize: '0.7rem', py: 0 }}>
            Clear
          </Button>
        )}
      </Stack>
    );
  }

  return null;
}
