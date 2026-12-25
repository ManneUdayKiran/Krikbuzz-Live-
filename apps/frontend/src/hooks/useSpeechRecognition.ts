import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceLanguageCode } from '@krikbuzz/shared';
import {
  getSpeechRecognitionConstructor,
  mapSpeechRecognitionError,
} from '../services/speechRecognition';
import type { SpeechRecognitionInstance } from '../types/speech';

export interface UseSpeechRecognitionResult {
  isSupported: boolean;
  isListening: boolean;
  isProcessing: boolean;
  transcript: string;
  interimTranscript: string;
  error: string | null;
  isPermissionDenied: boolean;
  selectedLanguage: VoiceLanguageCode;
  startListening: () => void;
  stopListening: () => void;
  cancelListening: () => void;
  resetTranscript: () => void;
}

export function useSpeechRecognition(
  selectedLanguage: VoiceLanguageCode,
  options?: { onFinalTranscript?: (text: string) => void },
): UseSpeechRecognitionResult {
  const voiceEnabled = import.meta.env.VITE_VOICE_ENABLED !== 'false';
  const isSupported = voiceEnabled && getSpeechRecognitionConstructor() !== null;

  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);

  const sessionRef = useRef<SpeechRecognitionInstance | null>(null);
  const sessionIdRef = useRef(0);
  const cancelledRef = useRef(false);
  const lastDeliveredSessionRef = useRef<number | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onFinalRef = useRef(options?.onFinalTranscript);
  onFinalRef.current = options?.onFinalTranscript;

  const clearBoundsTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const cleanupSession = useCallback(
    (abortMode: boolean) => {
      clearBoundsTimer();
      const active = sessionRef.current;
      sessionRef.current = null;
      if (active) {
        active.onstart = null;
        active.onresult = null;
        active.onerror = null;
        active.onend = null;
        try {
          if (abortMode) {
            active.abort();
          } else {
            active.stop();
          }
        } catch {
          // Ignore invalid state during cleanup
        }
      }
      setIsListening(false);
      setIsProcessing(false);
    },
    [clearBoundsTimer],
  );

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      cleanupSession(true);
    };
  }, [cleanupSession]);

  const startListening = useCallback(() => {
    if (!isSupported) {
      setError('Speech recognition is not supported in this browser.');
      return;
    }
    if (isPermissionDenied) {
      // Never repeatedly prompt a user after permission denial
      setError(mapSpeechRecognitionError('not-allowed').message);
      return;
    }

    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setError('Speech recognition is not available.');
      return;
    }

    // Cancel any existing session first so only one session runs at a time
    cleanupSession(true);
    cancelledRef.current = false;
    setError(null);
    setInterimTranscript('');
    setTranscript('');

    const currentSessionId = sessionIdRef.current + 1;
    sessionIdRef.current = currentSessionId;

    const rec = new Ctor();
    rec.lang = selectedLanguage;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    sessionRef.current = rec;

    let finalCaptured = '';

    rec.onstart = () => {
      if (sessionIdRef.current !== currentSessionId) return;
      setIsListening(true);
      setIsProcessing(false);
    };

    rec.onresult = (event) => {
      if (sessionIdRef.current !== currentSessionId || cancelledRef.current) return;

      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        if (!res || res.length === 0) continue;
        const text = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += text;
        } else {
          interim += text;
        }
      }

      if (interim) {
        setInterimTranscript(interim.trim());
      }
      if (finalChunk.trim()) {
        finalCaptured = `${finalCaptured} ${finalChunk}`.trim();
        setTranscript(finalCaptured);
        setInterimTranscript('');
        setIsProcessing(true);

        if (lastDeliveredSessionRef.current !== currentSessionId) {
          lastDeliveredSessionRef.current = currentSessionId;
          onFinalRef.current?.(finalCaptured);
        }
      }
    };

    rec.onerror = (ev) => {
      if (sessionIdRef.current !== currentSessionId) return;
      clearBoundsTimer();
      if (cancelledRef.current && ev.error === 'aborted') {
        return;
      }
      const mapped = mapSpeechRecognitionError(ev.error);
      setError(mapped.message);
      if (mapped.isPermissionDenied) {
        setIsPermissionDenied(true);
      }
      setIsListening(false);
      setIsProcessing(false);
    };

    rec.onend = () => {
      if (sessionIdRef.current !== currentSessionId) return;
      clearBoundsTimer();
      sessionRef.current = null;
      setIsListening(false);
      setIsProcessing(false);
    };

    try {
      setIsListening(true);
      rec.start();
      // Bounded single-question recording window (12 seconds max)
      timeoutRef.current = setTimeout(() => {
        if (sessionIdRef.current === currentSessionId && sessionRef.current) {
          try {
            sessionRef.current.stop();
          } catch {
            cleanupSession(false);
          }
        }
      }, 12_000);
    } catch {
      cleanupSession(true);
      setError('Could not start microphone recognition. Please check permissions.');
    }
  }, [cleanupSession, clearBoundsTimer, isPermissionDenied, isSupported, selectedLanguage]);

  const stopListening = useCallback(() => {
    cleanupSession(false);
  }, [cleanupSession]);

  const cancelListening = useCallback(() => {
    cancelledRef.current = true;
    setInterimTranscript('');
    setTranscript('');
    setError(null);
    cleanupSession(true);
  }, [cleanupSession]);

  const resetTranscript = useCallback(() => {
    setTranscript('');
    setInterimTranscript('');
    setError(null);
  }, []);

  return {
    isSupported,
    isListening,
    isProcessing,
    transcript,
    interimTranscript,
    error,
    isPermissionDenied,
    selectedLanguage,
    startListening,
    stopListening,
    cancelListening,
    resetTranscript,
  };
}
