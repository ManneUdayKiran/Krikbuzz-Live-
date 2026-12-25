import { COMMENTARY_MAX_CHARACTERS_DEFAULT } from '@krikbuzz/shared';
import { CommentaryGenerationError } from './commentary.errors.js';
import {
  ALLOWED_COMMENTARY_PLACEHOLDERS,
  structuredCommentaryOutputSchema,
} from './commentary.schemas.js';
import type { CommentaryFacts } from './commentary.types.js';

const HTML_OR_SCRIPT_RE = /<\/?[a-z][^>]*>|javascript:|on\w+=/i;
const URL_RE = /\bhttps?:\/\/|\bwww\./i;
const MARKDOWN_RE = /```|\*\*|__|~~|^#{1,6}\s/m;
const EMOJI_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

const UNSUPPORTED_CLAIM_PATTERNS: readonly { pattern: RegExp; reason: string }[] = [
  { pattern: /\b(?:century|hundred|half[\s-]?century|fifty)\b/i, reason: 'invented milestone' },
  { pattern: /\bhat[\s-]?trick\b/i, reason: 'invented hat-trick' },
  { pattern: /\bmatch[\s-]?winning\b/i, reason: 'invented match outcome' },
  { pattern: /\b(?:world\s+record|record\s+partnership)\b/i, reason: 'invented record' },
  {
    pattern: /\b\d+\s*(?:mph|kph|km\/h|metres|meters|yards)\b/i,
    reason: 'invented speed/distance',
  },
  {
    pattern:
      /\b(?:swing|outswing|inswing|seam\s+movement|extra\s+bounce|turning\s+track|flat\s+pitch)\b/i,
    reason: 'invented pitch/ball physics',
  },
  {
    pattern: /\b(?:crowd\s+erupts|crowd\s+goes\s+wild|roaring\s+crowd|packed\s+crowd)\b/i,
    reason: 'invented crowd reaction',
  },
  {
    pattern: /\b(?:stadium|weather|rain|overcast|floodlights)\b/i,
    reason: 'invented venue/weather',
  },
  {
    pattern: /\b(?:last\s+ball|tournament|trophy|required\s+runs)\b/i,
    reason: 'invented match context',
  },
  {
    pattern: /\b(?:stunning\s+catch|brilliant\s+catch|diving\s+catch|screamer)\b/i,
    reason: 'invented catch difficulty',
  },
];

const ALL_SHOT_DIRECTION_PATTERNS: readonly { key: string; pattern: RegExp }[] = [
  { key: 'cover', pattern: /\b(?:deep\s+)?(?:extra\s+)?cover\b/i },
  { key: 'long-on', pattern: /\blong[\s-]?on\b/i },
  { key: 'long-off', pattern: /\blong[\s-]?off\b/i },
  { key: 'mid-wicket', pattern: /\bmid[\s-]?wicket\b/i },
  { key: 'mid-on', pattern: /\bmid[\s-]?on\b/i },
  { key: 'mid-off', pattern: /\bmid[\s-]?off\b/i },
  { key: 'square leg', pattern: /\bsquare\s+leg\b/i },
  { key: 'fine leg', pattern: /\bfine\s+leg\b/i },
  { key: 'third man', pattern: /\bthird\s+man\b/i },
  { key: 'point', pattern: /\bbackward\s+point\b|\bdeep\s+point\b|\bpoint\s+region\b/i },
  { key: 'gully', pattern: /\bgully\b/i },
  { key: 'slip', pattern: /\bslip\b/i },
  { key: 'cow corner', pattern: /\bcow\s+corner\b/i },
];

const SPECIFIC_NAMED_SHOT_PATTERNS: readonly { keys: string[]; pattern: RegExp }[] = [
  { keys: ['cover drive', 'drive'], pattern: /\bcover\s+drive\b/i },
  { keys: ['lofted drive', 'drive'], pattern: /\blofted\s+drive\b/i },
  { keys: ['straight drive', 'drive'], pattern: /\bstraight\s+drive\b/i },
  { keys: ['pull', 'pull shot'], pattern: /\bpull\s+shot\b|\bpulls\b|\bpulled\b/i },
  { keys: ['hook', 'hook shot'], pattern: /\bhook\s+shot\b|\bhooks\b/i },
  { keys: ['sweep', 'reverse sweep'], pattern: /\b(?:reverse\s+)?sweep\b|\bswept\b/i },
  { keys: ['cut', 'square cut', 'late cut'], pattern: /\b(?:square|late)\s+cut\b/i },
  { keys: ['flick', 'leg glance'], pattern: /\bflicks?\b|\bleg\s+glance\b/i },
  { keys: ['scoop', 'ramp'], pattern: /\bscoop\b|\bramp\s+shot\b/i },
];

const ENGLISH_CRICKET_CAPITALIZED_ALLOWLIST = new Set([
  'a',
  'an',
  'and',
  'another',
  'as',
  'at',
  'away',
  'ball',
  'bat',
  'bowled',
  'bowler',
  'boundary',
  'bye',
  'byes',
  'calm',
  'caught',
  'clean',
  'collects',
  'crisp',
  'delivered',
  'delivery',
  'direct',
  'dismissed',
  'dot',
  'double',
  'each',
  'extra',
  'extras',
  'finds',
  'five',
  'for',
  'four',
  'free',
  'from',
  'full',
  'good',
  'hard',
  'here',
  'hit',
  'hits',
  'in',
  'into',
  'is',
  'it',
  'keeps',
  'lbw',
  'leg',
  'leg-bye',
  'line',
  'maiden',
  'neat',
  'nice',
  'no',
  'no-ball',
  'off',
  'on',
  'one',
  'out',
  'over',
  'paced',
  'played',
  'punished',
  'quick',
  'quiet',
  'run',
  'run-out',
  'runs',
  'safe',
  'sends',
  'sharp',
  'short',
  'single',
  'six',
  'smart',
  'solid',
  'steady',
  'straight',
  'strike',
  'stumped',
  'takes',
  'taken',
  'that',
  'the',
  'there',
  'this',
  'three',
  'through',
  'tidy',
  'tight',
  'to',
  'triple',
  'two',
  'well',
  'what',
  'wicket',
  'wide',
  'wides',
  'with',
  'worked',
]);

function buildOutcomeSummary(facts: CommentaryFacts): string {
  if (facts.isWicket) {
    return `${facts.wicketType?.toLowerCase().replace('_', ' ') ?? 'wicket'}`;
  }
  if (facts.boundaryType === 'SIX') return 'six';
  if (facts.boundaryType === 'FOUR') return 'four';
  if (facts.wideRuns > 0) return 'wide';
  if (facts.noBallRuns > 0) return 'no-ball';
  if (facts.legByeRuns > 0) return 'leg-bye';
  if (facts.byeRuns > 0) return 'bye';
  if (facts.totalRuns === 0) return 'dot ball';
  if (facts.runsOffBat === 1) return 'single';
  if (facts.runsOffBat === 2) return 'two runs';
  if (facts.runsOffBat === 3) return 'three runs';
  return `${facts.totalRuns} runs`;
}

function buildVerifiedCapitalizedTokens(facts: CommentaryFacts): Set<string> {
  const allowed = new Set<string>();
  const addWords = (text: string | null) => {
    if (!text) return;
    for (const token of text.split(/[\s\-']+/).filter(Boolean)) {
      allowed.add(token.toLowerCase());
    }
  };
  addWords(facts.batsman);
  addWords(facts.nonStriker);
  addWords(facts.bowler);
  addWords(facts.dismissedPlayer);
  addWords(facts.fielder);
  addWords(facts.shotType);
  addWords(facts.shotDirection);
  return allowed;
}

/**
 * Resolves verified placeholders and runs deterministic grounding rules against immutable delivery facts.
 * Note: Heuristic pattern checks catch explicit contradictions, unauthorized player names, impossible
 * run/boundary/wicket claims, and missing shot metadata; nuanced figurative phrasing remains a known
 * inherent boundary of non-human-reviewed LLM output.
 */
export function validateAndRenderCommentary(params: {
  rawOutput: unknown;
  facts: CommentaryFacts;
  maxCharacters?: number;
}): string {
  const maxChars = params.maxCharacters ?? COMMENTARY_MAX_CHARACTERS_DEFAULT;
  const parsed = structuredCommentaryOutputSchema.safeParse(params.rawOutput);
  if (!parsed.success) {
    throw new CommentaryGenerationError({
      code: 'INVALID_SCHEMA',
      message: parsed.error.issues[0]?.message ?? 'Invalid commentary schema',
      isRetryable: true,
    });
  }

  const templateText = parsed.data.commentary;

  if (templateText.includes('\n') || templateText.includes('\r')) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Commentary must strictly be a single line',
      isRetryable: true,
    });
  }

  if (
    HTML_OR_SCRIPT_RE.test(templateText) ||
    URL_RE.test(templateText) ||
    MARKDOWN_RE.test(templateText) ||
    EMOJI_RE.test(templateText)
  ) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Commentary contains forbidden HTML, URL, Markdown, or emoji formatting',
      isRetryable: true,
    });
  }

  // Validate placeholders before substitution
  const placeholderMatches = templateText.match(/\{[^}]*\}/g) ?? [];
  const allowedSet = new Set<string>(ALLOWED_COMMENTARY_PLACEHOLDERS);
  for (const ph of placeholderMatches) {
    if (!allowedSet.has(ph)) {
      throw new CommentaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: `Unknown commentary placeholder: ${ph}`,
        isRetryable: true,
      });
    }
    if (ph === '{fielder}' && !params.facts.fielder) {
      throw new CommentaryGenerationError({
        code: 'UNSUPPORTED_CLAIM',
        message: 'Fielder placeholder used when no fielder exists',
        isRetryable: true,
      });
    }
    if (ph === '{dismissedPlayer}' && !params.facts.dismissedPlayer) {
      throw new CommentaryGenerationError({
        code: 'UNSUPPORTED_CLAIM',
        message: 'Dismissed player placeholder used on non-wicket delivery',
        isRetryable: true,
      });
    }
    if (ph === '{shotType}' && !params.facts.shotType) {
      throw new CommentaryGenerationError({
        code: 'UNSUPPORTED_CLAIM',
        message: 'Shot type placeholder used when shotType is absent',
        isRetryable: true,
      });
    }
    if (ph === '{shotDirection}' && !params.facts.shotDirection) {
      throw new CommentaryGenerationError({
        code: 'UNSUPPORTED_CLAIM',
        message: 'Shot direction placeholder used when shotDirection is absent',
        isRetryable: true,
      });
    }
  }

  // Resolve verified placeholders
  const rendered = templateText
    .replaceAll('{batsman}', params.facts.batsman)
    .replaceAll('{bowler}', params.facts.bowler)
    .replaceAll('{fielder}', params.facts.fielder ?? '')
    .replaceAll('{dismissedPlayer}', params.facts.dismissedPlayer ?? '')
    .replaceAll('{shotType}', (params.facts.shotType ?? '').toLowerCase())
    .replaceAll('{shotDirection}', (params.facts.shotDirection ?? '').toLowerCase())
    .replaceAll('{outcome}', buildOutcomeSummary(params.facts))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (rendered.includes('{') || rendered.includes('}')) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Unresolved brace token remained after placeholder rendering',
      isRetryable: true,
    });
  }

  if (Array.from(rendered).length > maxChars) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: `Rendered commentary exceeds ${maxChars} characters`,
      isRetryable: true,
    });
  }

  // Validate factual claims on rendered commentary
  assertFactualGrounding(rendered, params.facts);
  return rendered;
}

function assertFactualGrounding(rendered: string, facts: CommentaryFacts): void {
  for (const item of UNSUPPORTED_CLAIM_PATTERNS) {
    if (item.pattern.test(rendered)) {
      throw new CommentaryGenerationError({
        code: 'UNSUPPORTED_CLAIM',
        message: `Unsupported commentary claim (${item.reason})`,
        isRetryable: true,
      });
    }
  }

  // A. Verify capitalized proper nouns belong to immutable delivery facts or cricket allowlist
  const verifiedTokens = buildVerifiedCapitalizedTokens(facts);
  const capitalizedMatches = rendered.match(/\b[A-Z][a-zA-Z]{2,}\b/g) ?? [];
  for (const token of capitalizedMatches) {
    const lower = token.toLowerCase();
    // Skip uppercase acronyms/outcome banners such as FOUR, SIX, OUT, LBW, RUN
    if (token === token.toUpperCase()) {
      continue;
    }
    if (!verifiedTokens.has(lower) && !ENGLISH_CRICKET_CAPITALIZED_ALLOWLIST.has(lower)) {
      throw new CommentaryGenerationError({
        code: 'UNSUPPORTED_CLAIM',
        message: `Unauthorized proper noun "${token}" in commentary`,
        isRetryable: true,
      });
    }
  }

  // B. Wicket consistency
  const wicketClaimRe =
    /(?:(?:^|\s)out[!.:]|\b(?:wicket|dismissed|clean\s+bowled|(?:was|is)\s+bowled|bowled\s+(?:him|by)|is\s+out|caught\s+by|lbw|run[\s-]?out|stumped|hit[\s-]?wicket)\b)/i;
  if (!facts.isWicket) {
    if (wicketClaimRe.test(rendered)) {
      throw new CommentaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: 'Non-wicket delivery contains dismissal claim',
        isRetryable: true,
      });
    }
  } else {
    if (
      facts.wicketType === 'CAUGHT' &&
      /\b(clean\s+bowled|bowls\s+|run[\s-]?out|lbw|stumped|hit[\s-]?wicket)\b/i.test(rendered)
    ) {
      throw new CommentaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: 'Caught wicket described with conflicting dismissal type',
        isRetryable: true,
      });
    }
    if (
      facts.wicketType === 'BOWLED' &&
      /\b(caught|run[\s-]?out|lbw|stumped|hit[\s-]?wicket)\b/i.test(rendered)
    ) {
      throw new CommentaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: 'Bowled wicket described with conflicting dismissal type',
        isRetryable: true,
      });
    }
    if (
      facts.wicketType === 'RUN_OUT' &&
      /\b(bowls\s+|clean\s+bowled|bowled\b|caught\s+by|lbw|stumped|hit[\s-]?wicket)\b/i.test(
        rendered,
      )
    ) {
      throw new CommentaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: 'Run-out wicket wrongly credited bowler or conflicting dismissal',
        isRetryable: true,
      });
    }
  }

  // C. Extras consistency
  if (facts.noBallRuns > 0 && !/\bno[\s-]?ball\b/i.test(rendered)) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'No-ball delivery omitted no-ball attribution',
      isRetryable: true,
    });
  }
  if (facts.noBallRuns === 0 && /\bno[\s-]?ball\b/i.test(rendered)) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Ordinary delivery falsely claimed no-ball',
      isRetryable: true,
    });
  }
  if (facts.wideRuns > 0 && !/\bwide\b/i.test(rendered)) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Wide delivery omitted wide attribution',
      isRetryable: true,
    });
  }
  if (facts.wideRuns === 0 && /\bwide\b/i.test(rendered)) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Non-wide delivery falsely claimed wide',
      isRetryable: true,
    });
  }
  if (facts.legByeRuns > 0 && !/\bleg[\s-]?bye/i.test(rendered)) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Leg-bye delivery omitted leg-bye attribution',
      isRetryable: true,
    });
  }
  if (
    facts.byeRuns > 0 &&
    facts.wideRuns === 0 &&
    facts.noBallRuns === 0 &&
    !/\bbyes?\b/i.test(rendered)
  ) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Bye delivery omitted bye attribution',
      isRetryable: true,
    });
  }

  // D. Run count & boundary consistency
  const isPureDot =
    facts.totalRuns === 0 &&
    !facts.isWicket &&
    facts.wideRuns === 0 &&
    facts.noBallRuns === 0 &&
    facts.byeRuns === 0 &&
    facts.legByeRuns === 0;
  if (
    isPureDot &&
    /\b(single|double|triple|two\s+runs?|three\s+runs?|four\b|six\b|boundary|1\s+run|2\s+runs?|3\s+runs?|4\s+runs?|6\s+runs?)\b/i.test(
      rendered,
    )
  ) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Dot delivery claimed runs or boundary',
      isRetryable: true,
    });
  }

  if (
    facts.runsOffBat === 1 &&
    facts.wideRuns === 0 &&
    facts.noBallRuns === 0 &&
    facts.byeRuns === 0 &&
    facts.legByeRuns === 0 &&
    /\b(no\s+run|dot\s+ball|two\b|double|2\s+runs?|three\b|triple|3\s+runs?|four\b|4\s+runs?|six\b|6\s+runs?|boundary)\b/i.test(
      rendered,
    )
  ) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Single-run delivery claimed incompatible run count or boundary',
      isRetryable: true,
    });
  }

  if (
    facts.boundaryType === 'FOUR' &&
    /\b(no\s+run|single|two\b|three\b|six\b|6\s+runs?)\b/i.test(rendered)
  ) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Boundary four conflicted with incompatible run claim',
      isRetryable: true,
    });
  }

  if (
    facts.boundaryType === 'SIX' &&
    /\b(no\s+run|single|two\b|three\b|four\b|4\s+runs?)\b/i.test(rendered)
  ) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Boundary six conflicted with incompatible run claim',
      isRetryable: true,
    });
  }

  if (
    facts.totalRuns === 4 &&
    facts.boundaryType !== 'FOUR' &&
    /\b(boundary|FOUR!)\b/.test(rendered)
  ) {
    throw new CommentaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Non-boundary four-run delivery falsely labeled a boundary',
      isRetryable: true,
    });
  }

  // E. Shot direction & shot type consistency
  const actualDirLower = facts.shotDirection?.toLowerCase() ?? null;
  for (const dir of ALL_SHOT_DIRECTION_PATTERNS) {
    if (dir.pattern.test(rendered)) {
      if (
        !actualDirLower ||
        (!actualDirLower.includes(dir.key.replace('-', '')) && !actualDirLower.includes(dir.key))
      ) {
        throw new CommentaryGenerationError({
          code: 'UNSUPPORTED_CLAIM',
          message: `Unsupported shot direction "${dir.key}"`,
          isRetryable: true,
        });
      }
    }
  }

  const actualShotLower = facts.shotType?.toLowerCase() ?? null;
  for (const shot of SPECIFIC_NAMED_SHOT_PATTERNS) {
    if (shot.pattern.test(rendered)) {
      const matched =
        actualShotLower !== null && shot.keys.some((k) => actualShotLower.includes(k));
      if (!matched) {
        throw new CommentaryGenerationError({
          code: 'UNSUPPORTED_CLAIM',
          message: 'Unsupported or contradicting shot type claimed',
          isRetryable: true,
        });
      }
    }
  }
}
