import { FormControl, MenuItem, Select, type SelectChangeEvent } from '@mui/material';
import type { VoiceLanguageCode } from '@krikbuzz/shared';

const LANGUAGE_LABELS: Array<{ code: VoiceLanguageCode; label: string }> = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { code: 'te-IN', label: 'తెలుగు (Telugu)' },
];

interface VoiceLanguageSelectorProps {
  value: VoiceLanguageCode;
  onChange: (next: VoiceLanguageCode) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function VoiceLanguageSelector({
  value,
  onChange,
  disabled = false,
  compact = false,
}: VoiceLanguageSelectorProps) {
  const handleChange = (event: SelectChangeEvent<string>) => {
    onChange(event.target.value as VoiceLanguageCode);
  };

  return (
    <FormControl size="small" disabled={disabled}>
      <Select
        value={value}
        onChange={handleChange}
        SelectDisplayProps={{ 'aria-label': 'Voice input and speech language' }}
        inputProps={{ 'aria-label': 'Voice input and speech language' }}
        sx={{
          fontSize: compact ? '0.72rem' : '0.8rem',
          height: compact ? 28 : 34,
          minWidth: compact ? 115 : 150,
          borderRadius: '6px',
        }}
      >
        {LANGUAGE_LABELS.map((item) => (
          <MenuItem key={item.code} value={item.code} sx={{ fontSize: '0.8rem' }}>
            {item.label}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
