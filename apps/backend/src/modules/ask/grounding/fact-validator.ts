import type { VerifiedFactPayload } from '../ask.types.js';

export interface NumericalGuardrailResult {
  valid: boolean;
  reason?: string;
}

const DISALLOWED_OUTPUT_RE =
  /(?:NaN|Infinity|\[object\s+Object\]|<\/?[a-z][^>]*>|\bselect\s+\*|\bdrop\s+table)/i;

function numbersRoughlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-4;
}

export function validateRenderedAnswer(
  answer: string,
  fact: VerifiedFactPayload,
): NumericalGuardrailResult {
  if (!answer || answer.trim().length === 0) {
    return { valid: false, reason: 'EMPTY_ANSWER' };
  }

  if (DISALLOWED_OUTPUT_RE.test(answer)) {
    return { valid: false, reason: 'UNSAFE_TOKEN_OR_NAN' };
  }

  // Reject impossible negative cricket metrics
  if (/(?:^|\s)-\d+(?:\.\d+)?\s+(?:runs?|wickets?|overs?|balls?|sixes|fours)\b/i.test(answer)) {
    return { valid: false, reason: 'NEGATIVE_CRICKET_METRIC' };
  }

  if (fact.status === 'UNSUPPORTED' || fact.status === 'AMBIGUOUS') {
    return { valid: true };
  }

  // Extract every standalone numeric literal emitted in the final response
  const rawNumbers = answer.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  const allowedSet = [...fact.allowedNumbers];
  // Structural ordinal/boundary constants safely referenced in phrasing
  if (fact.intent === 'COMPARE_TEAM_SCORES' || fact.intent === 'CURRENT_INNINGS') {
    allowedSet.push(1, 2);
  }
  if (fact.intent === 'REQUIRED_RUN_RATE' && answer.includes('0 legal deliveries left')) {
    allowedSet.push(0);
  }

  for (const token of rawNumbers) {
    const parsed = Number(token);
    if (!Number.isFinite(parsed)) {
      return { valid: false, reason: 'NON_FINITE_NUMBER' };
    }

    const matched = allowedSet.some((allowed) => numbersRoughlyEqual(allowed, parsed));
    if (!matched) {
      return {
        valid: false,
        reason: `UNVERIFIED_NUMBER_${token}`,
      };
    }
  }

  return { valid: true };
}
