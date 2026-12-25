import { useEffect, useState, type CompositionEvent, type KeyboardEvent } from 'react';
import { Alert, Box, IconButton, Stack, TextField, Typography } from '@mui/material';
import { ASK_MAX_QUESTION_LENGTH } from '@krikbuzz/shared';
import { SendHorizontal } from 'lucide-react';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { useVoicePreferences } from '../../hooks/useVoicePreferences';
import { DESIGN_TOKENS } from '../../theme/tokens';
import { VoiceInputButton } from '../voice/VoiceInputButton';
import { VoiceLanguageSelector } from '../voice/VoiceLanguageSelector';
import { VoicePermissionNotice } from '../voice/VoicePermissionNotice';
import { VoiceRecordingIndicator } from '../voice/VoiceRecordingIndicator';
import { VoiceTranscript } from '../voice/VoiceTranscript';

interface QuestionInputProps {
  onSubmit: (question: string) => void;
  onBeforeVoiceStart?: () => void;
  disabled?: boolean;
  isOffline?: boolean;
}

export function QuestionInput({
  onSubmit,
  onBeforeVoiceStart,
  disabled = false,
  isOffline = false,
}: QuestionInputProps) {
  const [value, setValue] = useState('');
  const [isComposing, setIsComposing] = useState(false);
  const [showPermissionDisclosure, setShowPermissionDisclosure] = useState(false);

  const { preferences, updatePreferences } = useVoicePreferences();
  const recognition = useSpeechRecognition(preferences.language, {
    onFinalTranscript: (recognizedText) => {
      const cleaned = recognizedText.trim();
      if (!cleaned) {
        return;
      }
      if (preferences.autoSubmitTranscript && !disabled && !isOffline) {
        setValue('');
        recognition.resetTranscript();
        onSubmit(cleaned);
        return;
      }
      setValue(cleaned);
    },
  });

  useEffect(() => {
    if (isOffline && recognition.isListening) {
      recognition.cancelListening();
    }
  }, [isOffline, recognition]);

  const trimmed = value.trim();
  const charCount = Array.from(value).length;
  const overLimit = charCount > ASK_MAX_QUESTION_LENGTH;
  const canSubmit = trimmed.length > 0 && !overLimit && !disabled && !isOffline;

  const submitCurrent = () => {
    if (!canSubmit) return;
    const toSend = trimmed;
    if (recognition.isListening) {
      recognition.cancelListening();
    } else {
      recognition.resetTranscript();
    }
    setValue('');
    onSubmit(toSend);
  };

  const handleVoiceButtonClick = () => {
    if (disabled || isOffline) {
      return;
    }
    if (recognition.isListening) {
      recognition.stopListening();
      return;
    }
    onBeforeVoiceStart?.();
    if (!preferences.permissionExplained) {
      setShowPermissionDisclosure(true);
      return;
    }
    recognition.startListening();
  };

  const handleConfirmPermissionNotice = () => {
    setShowPermissionDisclosure(false);
    updatePreferences({ permissionExplained: true });
    onBeforeVoiceStart?.();
    recognition.startListening();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !isComposing) {
      event.preventDefault();
      submitCurrent();
    }
  };

  const handleCompositionStart = (_event: CompositionEvent<HTMLDivElement>) => {
    setIsComposing(true);
  };

  const handleCompositionEnd = (_event: CompositionEvent<HTMLDivElement>) => {
    setIsComposing(false);
  };

  return (
    <Box
      sx={{
        p: 1.5,
        borderTop: `1px solid ${DESIGN_TOKENS.colors.borderDefault}`,
        backgroundColor: DESIGN_TOKENS.colors.bgPaper,
        pb: 'calc(12px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {isOffline && (
        <Alert severity="warning" sx={{ mb: 1, py: 0.35, borderRadius: '6px' }}>
          <Typography variant="caption">
            Live Ask the Match and online voice recognition are unavailable while offline.
          </Typography>
        </Alert>
      )}

      {showPermissionDisclosure && (
        <VoicePermissionNotice
          onConfirm={handleConfirmPermissionNotice}
          onDismiss={() => setShowPermissionDisclosure(false)}
        />
      )}

      <VoiceRecordingIndicator
        isListening={recognition.isListening}
        isProcessing={recognition.isProcessing}
        onStop={() => recognition.stopListening()}
        onCancel={() => {
          recognition.cancelListening();
        }}
      />

      <VoiceTranscript
        interimTranscript={recognition.interimTranscript}
        finalTranscript={recognition.transcript}
        error={recognition.error}
        onClear={() => {
          setValue('');
          recognition.resetTranscript();
        }}
      />

      <Stack direction="row" spacing={0.75} alignItems="flex-end">
        <TextField
          fullWidth
          multiline
          maxRows={4}
          size="small"
          value={value}
          disabled={disabled || isOffline}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onCompositionStart={handleCompositionStart}
          onCompositionEnd={handleCompositionEnd}
          placeholder={
            recognition.isListening
              ? 'Listening... speak your question'
              : 'Ask about scores, players, wickets or overs...'
          }
          inputProps={{
            'aria-label': 'Ask a question about this match',
            maxLength: ASK_MAX_QUESTION_LENGTH + 50,
          }}
          sx={{
            '& .MuiOutlinedInput-root': {
              borderRadius: '6px',
              backgroundColor: DESIGN_TOKENS.colors.bgDefault,
            },
          }}
        />

        <VoiceInputButton
          isSupported={recognition.isSupported}
          isListening={recognition.isListening}
          isProcessing={recognition.isProcessing}
          disabled={disabled}
          isOffline={isOffline}
          onClick={handleVoiceButtonClick}
        />

        <IconButton
          color="primary"
          onClick={submitCurrent}
          disabled={!canSubmit}
          aria-label="Send question"
          sx={{
            width: 40,
            height: 40,
            borderRadius: '6px',
            backgroundColor: canSubmit
              ? DESIGN_TOKENS.colors.primaryMain
              : DESIGN_TOKENS.colors.bgElevated,
            color: canSubmit ? '#04120A' : DESIGN_TOKENS.colors.textMuted,
            '&:hover': {
              backgroundColor: canSubmit
                ? DESIGN_TOKENS.colors.primaryLight
                : DESIGN_TOKENS.colors.bgElevated,
            },
            '&.Mui-disabled': {
              backgroundColor: DESIGN_TOKENS.colors.bgElevated,
              color: DESIGN_TOKENS.colors.textMuted,
            },
          }}
        >
          <SendHorizontal size={18} />
        </IconButton>
      </Stack>

      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        spacing={1}
        sx={{ mt: 0.75, px: 0.25 }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.7rem' }}>
            Enter to send
          </Typography>
          {recognition.isSupported && (
            <VoiceLanguageSelector
              compact
              value={preferences.language}
              disabled={recognition.isListening || isOffline}
              onChange={(language) => updatePreferences({ language })}
            />
          )}
        </Stack>
        <Typography
          variant="caption"
          color={overLimit ? 'error.main' : 'text.secondary'}
          sx={{ fontSize: '0.7rem', fontVariantNumeric: 'tabular-nums' }}
        >
          {charCount}/{ASK_MAX_QUESTION_LENGTH}
        </Typography>
      </Stack>
    </Box>
  );
}
