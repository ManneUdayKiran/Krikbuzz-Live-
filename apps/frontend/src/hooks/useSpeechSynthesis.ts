import { useCallback, useEffect, useState } from 'react';
import type { VoiceLanguageCode } from '@krikbuzz/shared';
import {
  formatCricketAnswerForSpeech,
  isSpeechSynthesisSupported,
  selectPreferredVoice,
} from '../services/speechSynthesis';

export function useSpeechSynthesis(selectedLanguage: VoiceLanguageCode) {
  const voiceEnabled = import.meta.env.VITE_VOICE_ENABLED !== 'false';
  const isSupported = voiceEnabled && isSpeechSynthesisSupported();

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => {
    if (!isSupported) return [];
    try {
      return window.speechSynthesis.getVoices();
    } catch {
      return [];
    }
  });
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (!isSupported) return;

    const loadVoices = () => {
      try {
        setVoices(window.speechSynthesis.getVoices());
      } catch {
        setVoices([]);
      }
    };

    loadVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', loadVoices);
      return () => {
        synth.removeEventListener('voiceschanged', loadVoices);
      };
    }
    return undefined;
  }, [isSupported]);

  const stop = useCallback(() => {
    if (!isSupported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
    setSpeakingMessageId(null);
    setIsPaused(false);
  }, [isSupported]);

  useEffect(() => {
    return () => {
      if (isSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore unmount cancel error
        }
      }
    };
  }, [isSupported]);

  const speak = useCallback(
    (messageId: string, rawText: string) => {
      if (!isSupported) return;
      const formatted = formatCricketAnswerForSpeech(rawText);
      if (!formatted) return;

      try {
        window.speechSynthesis.cancel();
        const utterance = new window.SpeechSynthesisUtterance(formatted);
        const preferred = selectPreferredVoice(voices, selectedLanguage);
        if (preferred) {
          utterance.voice = preferred;
          utterance.lang = preferred.lang;
        } else {
          utterance.lang = selectedLanguage;
        }
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        utterance.onstart = () => {
          setSpeakingMessageId(messageId);
          setIsPaused(false);
        };
        utterance.onend = () => {
          setSpeakingMessageId((curr) => (curr === messageId ? null : curr));
          setIsPaused(false);
        };
        utterance.onerror = () => {
          setSpeakingMessageId((curr) => (curr === messageId ? null : curr));
          setIsPaused(false);
        };

        setSpeakingMessageId(messageId);
        setIsPaused(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setSpeakingMessageId(null);
        setIsPaused(false);
      }
    },
    [isSupported, selectedLanguage, voices],
  );

  const pause = useCallback(() => {
    if (!isSupported) return;
    try {
      window.speechSynthesis.pause();
      setIsPaused(true);
    } catch {
      // Pause not reliably supported on all platforms
    }
  }, [isSupported]);

  const resume = useCallback(() => {
    if (!isSupported) return;
    try {
      window.speechSynthesis.resume();
      setIsPaused(false);
    } catch {
      // Resume not reliably supported on all platforms
    }
  }, [isSupported]);

  return {
    isSupported,
    availableVoicesCount: voices.length,
    speakingMessageId,
    isSpeaking: speakingMessageId !== null && !isPaused,
    isPaused,
    speak,
    stop,
    pause,
    resume,
  };
}
