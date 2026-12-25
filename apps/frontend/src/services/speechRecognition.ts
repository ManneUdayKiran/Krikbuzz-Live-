import type { SpeechRecognitionConstructor } from '../types/speech';

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export function mapSpeechRecognitionError(code: string): {
  message: string;
  isPermissionDenied: boolean;
} {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        message:
          'Microphone permission is blocked. Enable microphone access in your browser site settings to use voice input.',
        isPermissionDenied: true,
      };
    case 'audio-capture':
      return {
        message: 'No working microphone was detected on this device.',
        isPermissionDenied: false,
      };
    case 'no-speech':
      return {
        message: 'No speech detected. Try speaking clearly closer to the microphone.',
        isPermissionDenied: false,
      };
    case 'network':
      return {
        message:
          'Speech recognition requires an active network connection in this browser. Type your question instead.',
        isPermissionDenied: false,
      };
    case 'language-not-supported':
      return {
        message:
          'The selected voice language is unavailable in this browser. Try switching to English (India) or English (US).',
        isPermissionDenied: false,
      };
    case 'aborted':
      return {
        message: 'Voice recording stopped.',
        isPermissionDenied: false,
      };
    default:
      return {
        message: 'Voice recognition could not complete. You can type your question directly.',
        isPermissionDenied: false,
      };
  }
}
