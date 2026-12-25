import type { LocalModerationResult } from '@krikbuzz/shared';
import { normalizeTextForModeration } from './text-normalization.js';

const EXPLICIT_THREAT_PATTERNS: readonly RegExp[] = [
  /\b(?:i\s+will|gonna|going\s+to|im\s+going\s+to|we\s+will)\s+(?:kill|murder|shoot|stab|attack)\s+(?:you|him|her|them|everyone|u)\b/i,
  /\b(?:kill\s+(?:yourself|urself|you)|kys|hope\s+you\s+die|go\s+die)\b/i,
  /\b(?:bomb\s+the\s+(?:stadium|ground|match)|terrorist\s+attack)\b/i,
];

const SEVERE_HARASSMENT_PATTERNS: readonly RegExp[] = [
  /\b(?:fuck\s+(?:you|u|off)|motherfucker|mf|son\s+of\s+a\s+bitch|bitch\b|asshole|bastard|dickhead|slut|whore)\b/i,
  /\b(?:chutiya|madarchod|behenchod|bhosdike|haramkhor|gandu|randi)\b/i,
  /\b(?:lanjakodaka|lanja|modda|pooku|dengutha|boothulu)\b/i,
];

const HATE_SLUR_PATTERNS: readonly RegExp[] = [
  /\b(?:nigger|nigga|faggot|fag|kike|chink|paki|tranny)\b/i,
];

const SEXUAL_ABUSE_PATTERNS: readonly RegExp[] = [/\b(?:rape\s+(?:you|her|him|them)|rapist)\b/i];

const MALICIOUS_SPAM_PATTERNS: readonly RegExp[] = [
  /(.)\1{29,}/u, // 30+ identical consecutive characters (lets "GOOOOOAL" or "SIIIIX" pass cleanly)
  /(https?:\/\/\S+.*){3,}/i, // 3+ links in a single message
];

const INVISIBLE_OR_SYMBOL_ONLY_RE = /^[\s\p{P}\p{S}\p{Cf}\p{Cc}]+$/u;
const CONTAINS_EMOJI_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

/**
 * Economical first-layer filter blocking obvious explicit abuse, credible threats, slurs, and spam
 * without blocking legitimate cricket phrases ("kill the chase", "killer yorker", "destroyed that attack").
 */
export function evaluateLocalModeration(trimmedDisplayText: string): LocalModerationResult {
  const { normalizedText, collapsedLeetText, obfuscationDetected } =
    normalizeTextForModeration(trimmedDisplayText);

  if (
    INVISIBLE_OR_SYMBOL_ONLY_RE.test(trimmedDisplayText) &&
    !CONTAINS_EMOJI_RE.test(trimmedDisplayText)
  ) {
    return {
      decision: 'BLOCK',
      category: 'SPAM',
      reason: 'Message consists solely of punctuation or non-meaningful symbols',
    };
  }

  for (const pattern of EXPLICIT_THREAT_PATTERNS) {
    if (pattern.test(normalizedText) || pattern.test(collapsedLeetText)) {
      return {
        decision: 'BLOCK',
        category: 'THREAT',
        reason: 'Explicit violent threat detected',
      };
    }
  }

  for (const pattern of SEXUAL_ABUSE_PATTERNS) {
    if (pattern.test(normalizedText) || pattern.test(collapsedLeetText)) {
      return {
        decision: 'BLOCK',
        category: 'SEXUAL_ABUSE',
        reason: 'Sexually abusive expression detected',
      };
    }
  }

  for (const pattern of HATE_SLUR_PATTERNS) {
    if (pattern.test(normalizedText) || pattern.test(collapsedLeetText)) {
      return {
        decision: 'BLOCK',
        category: 'HATE',
        reason: 'Discriminatory slur detected',
      };
    }
  }

  for (const pattern of SEVERE_HARASSMENT_PATTERNS) {
    if (pattern.test(normalizedText) || pattern.test(collapsedLeetText)) {
      return {
        decision: 'BLOCK',
        category: 'HARASSMENT',
        reason: 'Explicit targeted profanity or harassment detected',
      };
    }
  }

  for (const pattern of MALICIOUS_SPAM_PATTERNS) {
    if (pattern.test(normalizedText)) {
      return {
        decision: 'BLOCK',
        category: 'SPAM',
        reason: 'Repetitive spam or link flooding detected',
      };
    }
  }

  return {
    decision: 'REVIEW',
    normalizedText,
    obfuscationDetected,
  };
}
