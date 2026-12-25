import { FormControlLabel, Stack, Switch, Typography } from '@mui/material';
import { useVoicePreferences } from '../../hooks/useVoicePreferences';
import { VoiceLanguageSelector } from './VoiceLanguageSelector';

export function VoiceSettings() {
  const { preferences, updatePreferences } = useVoicePreferences();

  return (
    <Stack spacing={1.25}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Typography variant="body2" fontWeight={600}>
          Voice Recognition &amp; Speech Language
        </Typography>
        <VoiceLanguageSelector
          value={preferences.language}
          onChange={(language) => updatePreferences({ language })}
        />
      </Stack>

      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={preferences.autoSubmitTranscript}
            onChange={(_e, checked) => updatePreferences({ autoSubmitTranscript: checked })}
          />
        }
        label={
          <Typography variant="body2" color="text.secondary">
            Automatically submit recognized voice question (off lets you edit first)
          </Typography>
        }
      />

      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={preferences.autoSpeakAnswers}
            onChange={(_e, checked) => updatePreferences({ autoSpeakAnswers: checked })}
          />
        }
        label={
          <Typography variant="body2" color="text.secondary">
            Read verified answers aloud automatically
          </Typography>
        }
      />
    </Stack>
  );
}
