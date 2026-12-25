import { IconButton, Tooltip } from '@mui/material';
import { Volume2, VolumeX } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface SpeakAnswerButtonProps {
  isSupported: boolean;
  isThisSpeaking: boolean;
  onSpeak: () => void;
  onStop: () => void;
}

export function SpeakAnswerButton({
  isSupported,
  isThisSpeaking,
  onSpeak,
  onStop,
}: SpeakAnswerButtonProps) {
  if (!isSupported) {
    return null;
  }

  return (
    <Tooltip title={isThisSpeaking ? 'Stop speaking' : 'Listen to answer'}>
      <IconButton
        size="small"
        onClick={isThisSpeaking ? onStop : onSpeak}
        aria-label={isThisSpeaking ? 'Stop speaking answer' : 'Listen to answer'}
        aria-pressed={isThisSpeaking}
        sx={{
          p: 0.5,
          flexShrink: 0,
          color: isThisSpeaking
            ? DESIGN_TOKENS.colors.primaryLight
            : DESIGN_TOKENS.colors.textSecondary,
        }}
      >
        {isThisSpeaking ? <VolumeX size={14} /> : <Volume2 size={14} />}
      </IconButton>
    </Tooltip>
  );
}
