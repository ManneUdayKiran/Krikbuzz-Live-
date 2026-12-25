import type { AskLanguage } from '@krikbuzz/shared';
import type { NormalizedQuestion } from '../ask.types.js';

const ABBREVIATION_MAP: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bsr\b/gi, 'strike rate'],
  [/\brrr\b/gi, 'required run rate'],
  [/\bcrr\b/gi, 'current run rate'],
  [/\brr\b/gi, 'run rate'],
  [/\bpp\b/gi, 'powerplay'],
  [/\bfow\b/gi, 'fall of wickets'],
  [/\b6s\b/gi, 'sixes'],
  [/\b4s\b/gi, 'fours'],
  [/\bwkts\b/gi, 'wickets'],
  [/\bwkt\b/gi, 'wicket'],
  [/\bovrs\b/gi, 'overs'],
  [/\bovr\b/gi, 'over'],
];

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const TELUGU_RE = /[\u0C00-\u0C7F]/;
const HINGLISH_HINT_RE =
  /\b(sabse|zyada|jyada|kisne|kitne|kitna|banaye|khela|chahiye|batao|kaun|kiska|kaunsa|hai|abhi|aakhri|pichhle|pehle|dusre)\b/i;
const TENGLISH_HINT_RE =
  /\b(ekkuva|evaru|chesaru|inni|enni|parugulu|kavali|ippudu|evariki|chala|gurinchi|chesindi|aadu|emindi|mundu)\b/i;

const PRONOUN_REFERENCE_RE =
  /\b(he|him|his|himself|she|her|they|them|their|that\s+over|same\s+player|same\s+bowler|same\s+batter|uska|uski|unhone|vadu|athanu|aa\s+over)\b/i;

export function detectLanguageHint(text: string): AskLanguage {
  if (DEVANAGARI_RE.test(text)) {
    return 'hi';
  }
  if (TELUGU_RE.test(text)) {
    return 'te';
  }
  if (HINGLISH_HINT_RE.test(text)) {
    return 'hinglish';
  }
  if (TENGLISH_HINT_RE.test(text)) {
    return 'tenglish';
  }
  return 'en';
}

export function detectComparisonOperator(text: string): 'eq' | 'gte' | 'gt' | 'lt' {
  const lower = text.toLowerCase();
  if (
    /\b(cross|crossed|reach|reached|past|over|more\s+than|above|at\s+least|completed|scored\s+at\s+least)\b/.test(
      lower,
    )
  ) {
    return 'gte';
  }
  if (/\b(less\s+than|below|under|fewer\s+than)\b/.test(lower)) {
    return 'lt';
  }
  return 'eq';
}

export function normalizeQuestionInput(raw: string): NormalizedQuestion {
  const trimmed = raw
    .trim()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ');

  let expanded = trimmed;
  for (const [pattern, replacement] of ABBREVIATION_MAP) {
    expanded = expanded.replace(pattern, replacement);
  }

  const normalizedText = expanded.replace(/\s+/g, ' ').trim();
  const lowerText = normalizedText.toLowerCase();
  const cacheKeyText = lowerText.replace(/[?!.,;:]+$/g, '').trim();

  const numMatch = /\b(\d{1,4})\b/.exec(lowerText);
  const comparisonNumberHint = numMatch?.[1] ? Number(numMatch[1]) : null;

  return {
    raw,
    trimmed,
    normalizedText,
    lowerText,
    cacheKeyText,
    languageHint: detectLanguageHint(trimmed),
    hasPronounReference: PRONOUN_REFERENCE_RE.test(lowerText),
    explicitClaimOperator: detectComparisonOperator(normalizedText),
    comparisonNumberHint,
  };
}
