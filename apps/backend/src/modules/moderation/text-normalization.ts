const ASCII_OBFUSCATION_INVISIBLES_RE =
  /(?<=[a-zA-Z0-9@$!*._-])[\u200B-\u200F\u2060\uFEFF]+(?=[a-zA-Z0-9@$!*._-])|[\u202A-\u202E\u2066-\u2069]/gu;
const MULTI_SPACE_RE = /[ \t]{2,}/g;
const REPEATED_SEPARATOR_ABUSE_RE = /([a-zA-Z])(?:[.\-_*~\s]{1,2}(?=[a-zA-Z])){2,}/g;

const LEET_CHAR_MAP: Record<string, string> = {
  '@': 'a',
  '4': 'a',
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '3': 'e',
  '5': 's',
  $: 's',
  '7': 't',
};

export interface NormalizedModerationText {
  normalizedText: string;
  collapsedLeetText: string;
  obfuscationDetected: boolean;
}

/**
 * Produces a normalization layer strictly for content moderation while leaving original display
 * text untouched. Preserves Telugu (\u0C00-\u0C7F), Devanagari (\u0900-\u097F), and valid emojis.
 */
export function normalizeTextForModeration(trimmedDisplayText: string): NormalizedModerationText {
  // NFC preserves canonical composition for Indic scripts without breaking matras/emoji sequences.
  const nfc = trimmedDisplayText.normalize('NFC');
  const strippedInvisibles = nfc.replace(ASCII_OBFUSCATION_INVISIBLES_RE, '');
  const whitespaceNormalized = strippedInvisibles.replace(MULTI_SPACE_RE, ' ').trim();

  // Detect deliberate dotted/spaced letter separation such as "f.u.c.k" or "b i t c h".
  let obfuscationDetected = strippedInvisibles !== nfc;
  const deSeparated = whitespaceNormalized.replace(REPEATED_SEPARATOR_ABUSE_RE, (match) => {
    const compact = match.replace(/[.\-_*~\s]+/g, '');
    if (compact.length >= 4) {
      obfuscationDetected = true;
      return compact;
    }
    return match;
  });

  // Produce lowercase + leetspeak folded representation solely for abuse classification.
  const lower = deSeparated.toLowerCase();
  let leetChanged = false;
  let leetFolded = '';
  for (let i = 0; i < lower.length; i += 1) {
    const ch = lower[i]!;
    const mapped = LEET_CHAR_MAP[ch];
    if (mapped && (/[a-z]/.test(lower[i - 1] ?? '') || /[a-z]/.test(lower[i + 1] ?? ''))) {
      leetFolded += mapped;
      leetChanged = true;
    } else {
      leetFolded += ch;
    }
  }

  if (leetChanged) {
    obfuscationDetected = true;
  }

  return {
    normalizedText: whitespaceNormalized,
    collapsedLeetText: leetFolded.replace(MULTI_SPACE_RE, ' ').trim(),
    obfuscationDetected,
  };
}
