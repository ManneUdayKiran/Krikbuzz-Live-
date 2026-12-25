import { CircularProgress, IconButton, Tooltip } from '@mui/material';
import { Mic, MicOff } from 'lucide-react';
import { DESIGN_TOKENS } from '../../theme/tokens';

interface VoiceInputButtonProps {
  isSupported: boolean;
  isListening: boolean;
  isProcessing: boolean;
  disabled?: boolean;
  isOffline?: boolean;
  onClick: () => void;
}

export function VoiceInputButton({
  isSupported,
  isListening,
  isProcessing,
  disabled = false,
  isOffline = false,
  onClick,
}: VoiceInputButtonProps) {
  if (!isSupported) {
    return (
      <Tooltip title="Voice input is unavailable in this browser; type your question">
        <span>
          <IconButton
            size="small"
            disabled
            aria-label="Voice input unsupported in this browser"
            sx={{
              width: 40,
              height: 40,
              borderRadius: '6px',
              backgroundColor: DESIGN_TOKENS.colors.bgElevated,
              color: DESIGN_TOKENS.colors.textMuted,
            }}
          >
            <MicOff size={18} />
          </IconButton>
        </span>
      </Tooltip>
    );
  }

  const label = isOffline
    ? 'Voice input unavailable offline'
    : isListening
      ? 'Stop voice input'
      : 'Ask by voice';

  return (
    <Tooltip title={label}>
      <span>
        <IconButton
          onClick={onClick}
          disabled={disabled || isOffline}
          aria-label={label}
          aria-pressed={isListening}
          sx={{
            width: 40,
            height: 40,
            borderRadius: '6px',
            backgroundColor: isListening
              ? 'rgba(34, 197, 94, 0.22)'
              : DESIGN_TOKENS.colors.bgElevated,
            border: isListening
              ? `1px solid ${DESIGN_TOKENS.colors.primaryMain}`
              : `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
            color: isListening
              ? DESIGN_TOKENS.colors.primaryLight
              : DESIGN_TOKENS.colors.textSecondary,
            '&:hover': {
              backgroundColor: isListening
                ? 'rgba(34, 197, 94, 0.3)'
                : DESIGN_TOKENS.colors.bgHover,
              color: DESIGN_TOKENS.colors.textPrimary,
            },
          }}
        >
          {isProcessing ? <CircularProgress size={16} color="inherit" /> : <Mic size={18} />}
        </IconButton>
      </span>
    </Tooltip>
  );
}
