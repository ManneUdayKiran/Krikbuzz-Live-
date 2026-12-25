import { useCallback, useState } from 'react';
import { DEFAULT_VOICE_LANGUAGE, VOICE_LANGUAGES, type VoiceLanguageCode } from '@krikbuzz/shared';

export interface VoicePreferences {
  language: VoiceLanguageCode;
  autoSpeakAnswers: boolean;
  autoSubmitTranscript: boolean;
  permissionExplained: boolean;
}

const STORAGE_KEY = 'krikbuzz.voice.preferences';

function resolveDefaultLanguage(): VoiceLanguageCode {
  const configured = import.meta.env.VITE_DEFAULT_VOICE_LANGUAGE;
  if (configured && (VOICE_LANGUAGES as readonly string[]).includes(configured)) {
    return configured as VoiceLanguageCode;
  }
  return DEFAULT_VOICE_LANGUAGE;
}

function readStoredPreferences(): VoicePreferences {
  const defaults: VoicePreferences = {
    language: resolveDefaultLanguage(),
    autoSpeakAnswers: false,
    autoSubmitTranscript: false,
    permissionExplained: false,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<VoicePreferences>;
    return {
      language:
        parsed.language && (VOICE_LANGUAGES as readonly string[]).includes(parsed.language)
          ? parsed.language
          : defaults.language,
      autoSpeakAnswers: Boolean(parsed.autoSpeakAnswers),
      autoSubmitTranscript: Boolean(parsed.autoSubmitTranscript),
      permissionExplained: Boolean(parsed.permissionExplained),
    };
  } catch {
    return defaults;
  }
}

export function useVoicePreferences() {
  const [preferences, setPreferences] = useState<VoicePreferences>(() => readStoredPreferences());

  const updatePreferences = useCallback((patch: Partial<VoicePreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  }, []);

  return {
    preferences,
    updatePreferences,
  };
}
