import { Alert, Button, Stack, Typography } from '@mui/material';
import { Mic } from 'lucide-react';

interface VoicePermissionNoticeProps {
  onConfirm: () => void;
  onDismiss: () => void;
}

export function VoicePermissionNotice({ onConfirm, onDismiss }: VoicePermissionNoticeProps) {
  return (
    <Alert
      severity="info"
      icon={<Mic size={16} />}
      sx={{ py: 0.75, mb: 1, borderRadius: '6px' }}
      action={
        <Stack direction="row" spacing={0.5}>
          <Button size="small" color="inherit" onClick={onDismiss}>
            Cancel
          </Button>
          <Button size="small" variant="contained" color="primary" onClick={onConfirm}>
            Allow &amp; Speak
          </Button>
        </Stack>
      }
    >
      <Typography variant="caption" display="block" color="text.primary">
        Voice input uses your browser&apos;s speech recognition service. Your browser may process
        audio through an external service. Krikbuzz sends the recognized text to Ask the Match.
      </Typography>
    </Alert>
  );
}
