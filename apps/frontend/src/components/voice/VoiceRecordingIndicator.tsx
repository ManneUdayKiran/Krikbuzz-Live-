import { Box, Button, Stack, Typography } from '@mui/material';
import { motion, useReducedMotion } from 'framer-motion';
import { Square, X } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface VoiceRecordingIndicatorProps {
  isListening: boolean;
  isProcessing: boolean;
  onStop: () => void;
  onCancel: () => void;
}

export function VoiceRecordingIndicator({
  isListening,
  isProcessing,
  onStop,
  onCancel,
}: VoiceRecordingIndicatorProps) {
  const shouldReduceMotion = useReducedMotion();

  if (!isListening && !isProcessing) {
    return null;
  }

  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        mb: 1,
        px: 1.25,
        py: 0.75,
        borderRadius: '6px',
        backgroundColor: 'rgba(34, 197, 94, 0.1)',
        border: `1px solid ${DESIGN_TOKENS.colors.primaryMain}55`,
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
        <Stack direction="row" alignItems="center" spacing={1}>
          {shouldReduceMotion ? (
            <Box
              aria-hidden="true"
              sx={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                backgroundColor: DESIGN_TOKENS.colors.primaryMain,
              }}
            />
          ) : (
            <motion.div
              aria-hidden="true"
              animate={{ scale: [1, 1.35, 1], opacity: [0.9, 0.45, 0.9] }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                backgroundColor: DESIGN_TOKENS.colors.primaryMain,
              }}
            />
          )}
          <Typography variant="caption" fontWeight={700} color="primary.light">
            {isProcessing ? 'Finalizing transcript...' : 'Listening... Speak your match question'}
          </Typography>
        </Stack>

        <Stack direction="row" spacing={0.5}>
          <Button
            size="small"
            variant="outlined"
            color="primary"
            startIcon={<Square size={12} />}
            onClick={onStop}
            sx={{ py: 0.25, px: 1, fontSize: '0.72rem', minHeight: 26 }}
          >
            Stop
          </Button>
          <Button
            size="small"
            variant="text"
            color="inherit"
            startIcon={<X size={12} />}
            onClick={onCancel}
            sx={{ py: 0.25, px: 0.75, fontSize: '0.72rem', minHeight: 26 }}
          >
            Cancel
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
