import type { VoiceLanguageCode } from '@krikbuzz/shared';

/**
 * Deterministic cricket-aware spoken text formatter.
 * Converts overs (`17.2 overs` -> `17 overs and 2 balls`) and scores (`156/4` -> `156 for 4`)
 * without altering ordinary decimal run rates (`9.25`) or inventing numbers.
 */
export function formatCricketAnswerForSpeech(rawText: string): string {
  let out = rawText.trim();
  if (!out) return '';

  // Cricket overs notation followed explicitly by "over(s)" or "ov"
  out = out.replace(
    /\b(\d+)\.([0-6])\s+(?:overs?|ov\.?)\b/gi,
    (_m, wholeOvers: string, ballsStr: string) => {
      const o = Number(wholeOvers);
      const b = Number(ballsStr);
      const overLabel = o === 1 ? 'over' : 'overs';
      if (b === 0) {
        return `${o} ${overLabel}`;
      }
      const ballLabel = b === 1 ? 'ball' : 'balls';
      return `${o} ${overLabel} and ${b} ${ballLabel}`;
    },
  );

  // Cricket score slash notation (e.g., 156/4 -> 156 for 4) without matching dates or URLs
  out = out.replace(/\b(\d{1,3})\/(\d{1,2})\b/g, '$1 for $2');

  // Common scoreboard abbreviations
  out = out.replace(/\bCRR\b/g, 'current run rate');
  out = out.replace(/\bRRR\b/g, 'required run rate');
  out = out.replace(/\bSR\b/g, 'strike rate');
  out = out.replace(/\bEcon\b/gi, 'economy');

  return out;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function selectPreferredVoice(
  voices: SpeechSynthesisVoice[],
  lang: VoiceLanguageCode,
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
  if (exact) return exact;
  const langPrefix = lang.split('-')[0]!.toLowerCase();
  const family = voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
  if (family) return family;
  const defaultVoice = voices.find((v) => v.default);
  return defaultVoice ?? voices[0] ?? null;
}
