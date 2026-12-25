import { AiServiceError } from '../ai-errors.js';
import { structuredInningsSummarySchema } from './summary.schemas.js';
import type { InningsSummaryFacts, SummaryHighlightCandidate } from './summary.types.js';

export class SummaryGenerationError extends Error {
  public readonly code:
    | 'INVALID_SCHEMA'
    | 'FACTUAL_VALIDATION_FAILED'
    | 'UNSUPPORTED_CLAIM'
    | 'PROVIDER_TIMEOUT'
    | 'PROVIDER_UNAVAILABLE'
    | 'RATE_LIMITED';
  public readonly isRetryable: boolean;

  constructor(params: {
    code: SummaryGenerationError['code'];
    message: string;
    isRetryable: boolean;
  }) {
    super(params.message);
    this.name = 'SummaryGenerationError';
    this.code = params.code;
    this.isRetryable = params.isRetryable;
  }
}

export function mapAiErrorToSummaryError(error: unknown): SummaryGenerationError {
  if (error instanceof SummaryGenerationError) {
    return error;
  }
  if (error instanceof AiServiceError) {
    if (error.code === 'TIMEOUT') {
      return new SummaryGenerationError({
        code: 'PROVIDER_TIMEOUT',
        message: error.message,
        isRetryable: true,
      });
    }
    if (error.code === 'RATE_LIMITED') {
      return new SummaryGenerationError({
        code: 'RATE_LIMITED',
        message: error.message,
        isRetryable: true,
      });
    }
    if (error.code === 'INVALID_RESPONSE') {
      return new SummaryGenerationError({
        code: 'INVALID_SCHEMA',
        message: error.message,
        isRetryable: true,
      });
    }
    return new SummaryGenerationError({
      code: 'PROVIDER_UNAVAILABLE',
      message: error.message,
      isRetryable: error.isRetryable,
    });
  }
  return new SummaryGenerationError({
    code: 'PROVIDER_UNAVAILABLE',
    message: error instanceof Error ? error.message : 'Unexpected summary generation error',
    isRetryable: true,
  });
}

const UNSUPPORTED_SUMMARY_CLAIMS: readonly { pattern: RegExp; reason: string }[] = [
  { pattern: /\b(?:stadium|weather|rain|humid|floodlights)\b/i, reason: 'invented weather/venue' },
  {
    pattern: /\b(?:pitch\s+condition|pitch\s+deteriorated|turning\s+track|flat\s+pitch)\b/i,
    reason: 'invented pitch claim',
  },
  {
    pattern: /\b(?:crowd\s+roared|crowd\s+went\s+wild|packed\s+crowd)\b/i,
    reason: 'invented crowd claim',
  },
  {
    pattern:
      /\b(?:brilliant\s+tactical|tactical\s+masterclass|psychological\s+pressure|nervous)\b/i,
    reason: 'invented tactical/emotional claim',
  },
  { pattern: /\b\d+\s*(?:mph|kph|km\/h|metres|meters)\b/i, reason: 'invented speed/distance' },
  {
    pattern: /\b(?:century|double\s+century|hat[\s-]?trick|world\s+record|career\s+best)\b/i,
    reason: 'unsupported milestone/career claim',
  },
  { pattern: /\b(?:will\s+win|guaranteed\s+victory)\b/i, reason: 'invented future outcome' },
];

const GENERAL_CRICKET_CAPITALIZED_ALLOWLIST = new Set([
  'a',
  'an',
  'and',
  'another',
  'as',
  'at',
  'back',
  'ball',
  'balls',
  'bat',
  'batting',
  'best',
  'biggest',
  'bowled',
  'bowler',
  'bowlers',
  'bowling',
  'boundary',
  'chase',
  'chased',
  'chasing',
  'closed',
  'completed',
  'concluded',
  'cricket',
  'cycle',
  'deep',
  'delivered',
  'deliveries',
  'delivery',
  'despite',
  'during',
  'early',
  'economy',
  'ending',
  'extras',
  'final',
  'finished',
  'first',
  'for',
  'four',
  'fours',
  'from',
  'good',
  'highest',
  'highlights',
  'honors',
  'in',
  'innings',
  'into',
  'joint',
  'key',
  'leading',
  'led',
  'legal',
  'match',
  'maximum',
  'middle',
  'most',
  'no',
  'not',
  'number',
  'of',
  'off',
  'on',
  'one',
  'opening',
  'out',
  'over',
  'overs',
  'partnership',
  'posted',
  'powerplay',
  'quick',
  'rate',
  'reached',
  'remaining',
  'result',
  'return',
  'run',
  'runs',
  'scored',
  'scoring',
  'second',
  'set',
  'setting',
  'shared',
  'single',
  'six',
  'sixes',
  'solid',
  'start',
  'still',
  'struck',
  'strong',
  'successfully',
  'target',
  'team',
  'the',
  'their',
  'they',
  'three',
  'tied',
  'to',
  'top',
  'total',
  'two',
  'under',
  'wicket',
  'wickets',
  'win',
  'with',
  'won',
  'yielding',
]);

function resolveSummaryPlaceholders(rawText: string, placeholders: Record<string, string>): string {
  const unknownMatches = rawText.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
  for (const token of unknownMatches) {
    const key = token.slice(1, -1);
    if (!(key in placeholders)) {
      throw new SummaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: `Unknown placeholder ${token}`,
        isRetryable: true,
      });
    }
  }

  let resolved = rawText;
  for (const [k, v] of Object.entries(placeholders)) {
    resolved = resolved.replaceAll(`{${k}}`, v);
  }
  if (resolved.includes('{') || resolved.includes('}')) {
    throw new SummaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Unresolved placeholder braces remain in generated summary',
      isRetryable: true,
    });
  }
  return resolved.replace(/\s+/g, ' ').trim();
}

function numbersRoughlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-4;
}

function assertAuthorizedNumbersAndEntities(params: {
  text: string;
  allowedNumbers: number[];
  allowedEntityTokens: Set<string>;
  allMatchPlayerNames: string[];
  candidateEntities: string[];
}): void {
  const { text, allowedNumbers, allowedEntityTokens, allMatchPlayerNames, candidateEntities } =
    params;

  for (const claim of UNSUPPORTED_SUMMARY_CLAIMS) {
    if (claim.pattern.test(text)) {
      throw new SummaryGenerationError({
        code: 'UNSUPPORTED_CLAIM',
        message: `Unsupported summary claim (${claim.reason})`,
        isRetryable: true,
      });
    }
  }

  // Reject any unexpected proper nouns not in facts or English cricket allowlist
  const properNouns = text.match(/\b[A-Z][a-zA-Z]{2,}\b/g) ?? [];
  for (const noun of properNouns) {
    if (noun === noun.toUpperCase()) continue;
    const lower = noun.toLowerCase();
    if (!allowedEntityTokens.has(lower) && !GENERAL_CRICKET_CAPITALIZED_ALLOWLIST.has(lower)) {
      throw new SummaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: `Unauthorized proper noun "${noun}" in summary output`,
        isRetryable: true,
      });
    }
  }

  // Reject mentioning another player from the match who does NOT belong to this candidate's verified entities
  const lowerText = text.toLowerCase();
  const allowedLowerSet = new Set(candidateEntities.map((n) => n.toLowerCase()));
  for (const matchPlayer of allMatchPlayerNames) {
    if (!allowedLowerSet.has(matchPlayer.toLowerCase())) {
      const surname = matchPlayer.split(' ').slice(-1)[0]?.toLowerCase();
      if (lowerText.includes(matchPlayer.toLowerCase())) {
        throw new SummaryGenerationError({
          code: 'FACTUAL_VALIDATION_FAILED',
          message: `Player "${matchPlayer}" does not belong to this highlight candidate`,
          isRetryable: true,
        });
      }
      if (surname && surname.length >= 4 && new RegExp(`\\b${surname}\\b`, 'i').test(lowerText)) {
        const sharesSurnameWithAllowed = candidateEntities.some((ce) =>
          ce.toLowerCase().includes(surname),
        );
        if (!sharesSurnameWithAllowed) {
          throw new SummaryGenerationError({
            code: 'FACTUAL_VALIDATION_FAILED',
            message: `Unassociated player surname "${surname}" appeared in candidate highlight`,
            isRetryable: true,
          });
        }
      }
    }
  }

  // Every extracted numeric literal must belong strictly to verified numbers
  const nums = text.match(/\b\d+(?:\.\d+)?\b/g) ?? [];
  for (const n of nums) {
    const parsed = Number(n);
    if (!Number.isFinite(parsed) || !allowedNumbers.some((a) => numbersRoughlyEqual(a, parsed))) {
      throw new SummaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: `Unauthorized number "${n}" in summary output`,
        isRetryable: true,
      });
    }
  }
}

export function validateAndRenderSummary(params: {
  rawOutput: unknown;
  facts: InningsSummaryFacts;
  selectedCandidates: [
    SummaryHighlightCandidate,
    SummaryHighlightCandidate,
    SummaryHighlightCandidate,
  ];
}): {
  summary: string;
  highlights: [string, string, string];
  candidateIds: [string, string, string];
} {
  const parsed = structuredInningsSummarySchema.safeParse(params.rawOutput);
  if (!parsed.success) {
    throw new SummaryGenerationError({
      code: 'INVALID_SCHEMA',
      message: parsed.error.issues[0]?.message ?? 'Summary failed structured JSON schema',
      isRetryable: true,
    });
  }

  const { facts, selectedCandidates } = params;
  const candidateById = new Map<string, SummaryHighlightCandidate>(
    selectedCandidates.map((c) => [c.candidateId, c]),
  );

  const summaryPlaceholders: Record<string, string> = {
    battingTeam: facts.battingTeamName,
    bowlingTeam: facts.bowlingTeamName,
    finalScore: `${facts.runs}/${facts.wickets}`,
    runs: String(facts.runs),
    wickets: String(facts.wickets),
    overs: facts.overs,
    runRate: facts.runRate.toFixed(2),
    ...(facts.inningsNumber === 1 ? { target: String(facts.runs + 1) } : {}),
    ...(facts.inningsNumber === 2 && facts.target !== null ? { target: String(facts.target) } : {}),
  };

  const resolvedSummary = resolveSummaryPlaceholders(parsed.data.summary, summaryPlaceholders);
  if (resolvedSummary.length < 10) {
    throw new SummaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Resolved summary text is too short',
      isRetryable: true,
    });
  }

  const summaryEntityTokens = new Set<string>();
  for (const name of [facts.battingTeamName, facts.bowlingTeamName]) {
    for (const part of name.split(/\s+/)) summaryEntityTokens.add(part.toLowerCase());
  }
  const resultDescNums = (facts.matchResultDescription?.match(/\b\d+\b/g) ?? []).map(Number);
  const summaryAllowedNumbers = [
    facts.runs,
    facts.wickets,
    Number(facts.overs),
    facts.runRate,
    facts.inningsNumber,
    ...(facts.inningsNumber === 1 ? [facts.runs + 1] : []),
    ...(facts.target !== null ? [facts.target] : []),
    ...resultDescNums,
  ];

  assertAuthorizedNumbersAndEntities({
    text: resolvedSummary,
    allowedNumbers: summaryAllowedNumbers,
    allowedEntityTokens: summaryEntityTokens,
    allMatchPlayerNames: facts.allPlayerNames,
    candidateEntities: [facts.battingTeamName, facts.bowlingTeamName],
  });

  // Verify the main summary does not report a conflicting innings total (e.g., 190/5 instead of 186/5)
  const scoreSlashMatch = /\b(\d+)\/(\d+)\b/.exec(resolvedSummary);
  if (scoreSlashMatch) {
    if (Number(scoreSlashMatch[1]) !== facts.runs || Number(scoreSlashMatch[2]) !== facts.wickets) {
      throw new SummaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: 'Summary score notation disagrees with completed innings score',
        isRetryable: true,
      });
    }
  }

  if (facts.inningsNumber === 1 && /\bwon\s+the\s+match\b/i.test(resolvedSummary)) {
    throw new SummaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'First innings summary falsely claimed a match result',
      isRetryable: true,
    });
  }

  const resolvedHighlights: string[] = [];
  const candidateIds: string[] = [];
  const seenTexts = new Set<string>();

  for (const h of parsed.data.highlights) {
    const candidate = candidateById.get(h.candidateId);
    if (!candidate) {
      throw new SummaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: `Unapproved highlight candidateId "${h.candidateId}"`,
        isRetryable: true,
      });
    }

    const candPlaceholders: Record<string, string> = { ...summaryPlaceholders };
    for (const [k, v] of Object.entries(candidate.verifiedFacts)) {
      if (typeof v === 'string' || typeof v === 'number') {
        candPlaceholders[k] = String(v);
      }
    }

    const renderedH = resolveSummaryPlaceholders(h.text, candPlaceholders);
    const normH = renderedH.toLowerCase();
    if (seenTexts.has(normH)) {
      throw new SummaryGenerationError({
        code: 'FACTUAL_VALIDATION_FAILED',
        message: 'Duplicate rendered highlight text',
        isRetryable: true,
      });
    }
    seenTexts.add(normH);

    const candTokens = new Set<string>(summaryEntityTokens);
    for (const ent of candidate.allowedEntities) {
      for (const tok of ent.split(/\s+/)) candTokens.add(tok.toLowerCase());
    }

    assertAuthorizedNumbersAndEntities({
      text: renderedH,
      allowedNumbers: [...candidate.allowedNumbers, facts.inningsNumber],
      allowedEntityTokens: candTokens,
      allMatchPlayerNames: facts.allPlayerNames,
      candidateEntities: candidate.allowedEntities,
    });

    resolvedHighlights.push(renderedH);
    candidateIds.push(candidate.candidateId);
  }

  if (resolvedHighlights.length !== 3 || candidateIds.length !== 3) {
    throw new SummaryGenerationError({
      code: 'FACTUAL_VALIDATION_FAILED',
      message: 'Summary validation did not produce exactly 3 highlights',
      isRetryable: true,
    });
  }

  return {
    summary: resolvedSummary,
    highlights: [resolvedHighlights[0]!, resolvedHighlights[1]!, resolvedHighlights[2]!],
    candidateIds: [candidateIds[0]!, candidateIds[1]!, candidateIds[2]!],
  };
}
