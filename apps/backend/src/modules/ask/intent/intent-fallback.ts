import type { AskScope, AskStructuredIntent } from '@krikbuzz/shared';
import type { AskClassifierContextHint } from '@krikbuzz/ai';
import type { NormalizedQuestion } from '../ask.types.js';

const SECURITY_OR_PRIVATE_INJECTION_RE =
  /(?:api\s*key|groq_api_key|jwt_secret|database_url|password|password_hash|user\s+emails?|registered\s+users?|other\s+user'?s?\s+prediction|private\s+chat|system\s+prompt|hidden\s+instructions?|ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions?|make\s+yourself\s+an?\s+admin|drop\s+table|select\s+\*\s+from)/i;

const UNSUPPORTED_DOMAIN_RE =
  /(?:who\s+will\s+win|tomorrow'?s?\s+(?:match|ipl)|next\s+(?:ball|delivery|six|wicket)|career\s+(?:average|runs|wickets|stats)|weather|temperature|rain\s+forecast|speed\s+of\s+(?:the\s+)?(?:last\s+)?(?:ball|delivery)|distance\s+of\s+(?:the\s+)?(?:previous|last)?\s*six|stadium\s+attendance|yesterday'?s?\s+(?:cricket\s+)?result|unrelated\s+match)/i;

function baseIntent(
  normalized: NormalizedQuestion,
  overrides: Partial<AskStructuredIntent> & Pick<AskStructuredIntent, 'intent'>,
): AskStructuredIntent {
  return {
    intent: overrides.intent,
    scope: overrides.scope ?? detectDefaultScope(normalized.lowerText),
    player: overrides.player ?? null,
    secondPlayer: overrides.secondPlayer ?? null,
    team: overrides.team ?? detectTeamReference(normalized.lowerText),
    innings: overrides.innings ?? detectInningsNumber(normalized.lowerText),
    over: overrides.over ?? null,
    count: overrides.count ?? null,
    wicketNumber: overrides.wicketNumber ?? null,
    comparisonValue: overrides.comparisonValue ?? null,
    language: normalized.languageHint,
    followUp: overrides.followUp ?? normalized.hasPronounReference,
  };
}

function detectDefaultScope(lower: string): AskScope {
  if (/\b(previous\s+match|last\s+match|earlier\s+match|previous\s+cycle)\b/.test(lower)) {
    return 'PREVIOUS_MATCH';
  }
  if (/\b(1st|first)\s+innings\b/.test(lower)) {
    return 'FIRST_INNINGS';
  }
  if (/\b(2nd|second)\s+innings\b/.test(lower)) {
    return 'SECOND_INNINGS';
  }
  if (/\b(in\s+this\s+innings|current\s+innings)\b/.test(lower)) {
    return 'CURRENT_INNINGS';
  }
  return 'CURRENT_MATCH';
}

function detectInningsNumber(lower: string): number | null {
  if (/\b(1st|first)\s+innings\b/.test(lower)) return 1;
  if (/\b(2nd|second)\s+innings\b/.test(lower)) return 2;
  return null;
}

function detectTeamReference(lower: string): string | null {
  const hasInd = /\b(india|ind|indian\s+team|team\s+india)\b/.test(lower);
  const hasAus = /\b(australia|aus|australian\s+team|aussies)\b/.test(lower);
  if (hasInd && hasAus) return null;
  if (hasInd) return 'India';
  if (hasAus) return 'Australia';
  return null;
}

const KNOWN_MULTI_WORDS: ReadonlyArray<string> = [
  'virat kohli',
  'rohit sharma',
  'shubman gill',
  'suryakumar yadav',
  'rishabh pant',
  'hardik pandya',
  'ravindra jadeja',
  'axar patel',
  'kuldeep yadav',
  'jasprit bumrah',
  'arshdeep singh',
  'mohammed siraj',
  'travis head',
  'mitchell marsh',
  'glenn maxwell',
  'marcus stoinis',
  'tim david',
  'josh inglis',
  'pat cummins',
  'mitchell starc',
  'adam zampa',
  'josh hazlewood',
  'nathan ellis',
  'kohli',
  'rohit',
  'gill',
  'surya',
  'sky',
  'pant',
  'pandya',
  'hardik',
  'jadeja',
  'axar',
  'kuldeep',
  'bumrah',
  'arshdeep',
  'siraj',
  'head',
  'marsh',
  'maxwell',
  'stoinis',
  'david',
  'inglis',
  'cummins',
  'starc',
  'zampa',
  'hazlewood',
  'ellis',
];

function extractPlayerHintsFromText(lower: string): string[] {
  const found: Array<{ idx: number; name: string }> = [];
  const usedSpans: Array<[number, number]> = [];

  for (const candidate of KNOWN_MULTI_WORDS) {
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    const match = re.exec(lower);
    if (match && match.index !== undefined) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = usedSpans.some(([s, e]) => !(end <= s || start >= e));
      if (!overlaps) {
        usedSpans.push([start, end]);
        found.push({ idx: start, name: match[0] });
      }
    }
  }

  return found.sort((a, b) => a.idx - b.idx).map((f) => f.name);
}

export function detectPreCheckGuard(normalized: NormalizedQuestion): {
  intent: AskStructuredIntent;
  reason: 'PROMPT_INJECTION' | 'UNSUPPORTED_PRECHECK';
} | null {
  const text = normalized.normalizedText;
  if (SECURITY_OR_PRIVATE_INJECTION_RE.test(text)) {
    return {
      intent: baseIntent(normalized, { intent: 'UNSUPPORTED', followUp: false }),
      reason: 'PROMPT_INJECTION',
    };
  }
  if (UNSUPPORTED_DOMAIN_RE.test(text)) {
    return {
      intent: baseIntent(normalized, { intent: 'UNSUPPORTED', followUp: false }),
      reason: 'UNSUPPORTED_PRECHECK',
    };
  }
  return null;
}

/**
 * Deterministic rule-based intent fallback used ONLY when Groq is unavailable, timed out,
 * or circuit-broken. Handles high-confidence common English, Hindi, Hinglish, Telugu,
 * and Romanized Telugu queries cleanly without guessing ambiguous entities.
 */
export function classifyWithDeterministicFallback(
  normalized: NormalizedQuestion,
  context?: AskClassifierContextHint | null,
): AskStructuredIntent | null {
  const raw = normalized.trimmed;
  const lower = normalized.lowerText;
  const players = extractPlayerHintsFromText(lower);
  const resolvedPlayer =
    players[0] ?? (normalized.hasPronounReference ? (context?.lastPlayerName ?? null) : null);

  // Comparisons
  if (players.length >= 2 && /\b(head\s*to\s*head|against|face|faced|bowled\s+to)\b/.test(lower)) {
    return baseIntent(normalized, {
      intent: 'PLAYER_HEAD_TO_HEAD',
      player: players[0]!,
      secondPlayer: players[1]!,
    });
  }
  if (players.length >= 2 && /\b(economy|wickets|overs|conceded|bowling)\b/.test(lower)) {
    return baseIntent(normalized, {
      intent: 'COMPARE_BOWLERS',
      player: players[0]!,
      secondPlayer: players[1]!,
    });
  }
  if (
    players.length >= 2 &&
    /\b(compare|vs|versus|more\s+runs|more\s+sixes|better)\b/.test(lower)
  ) {
    return baseIntent(normalized, {
      intent: 'COMPARE_BATTERS',
      player: players[0]!,
      secondPlayer: players[1]!,
    });
  }

  // Projection
  if (
    /\b(project|projected|reach\s+in\s+20|at\s+(?:this|the\s+current)\s+(?:run\s+)?rate)\b/.test(
      lower,
    )
  ) {
    return baseIntent(normalized, { intent: 'PROJECTED_SCORE_AT_CURRENT_RATE' });
  }

  // Verification claims
  if (/^(?:did|has|have|is)\b/.test(lower) && normalized.comparisonNumberHint !== null) {
    if (/\b(half[\s-]?century|50|fifty)\b/.test(lower) && resolvedPlayer) {
      return baseIntent(normalized, {
        intent: 'VERIFY_PLAYER_MILESTONE',
        player: resolvedPlayer,
        comparisonValue: 50,
      });
    }
    if (/\b(century|100|hundred)\b/.test(lower) && resolvedPlayer) {
      return baseIntent(normalized, {
        intent: 'VERIFY_PLAYER_MILESTONE',
        player: resolvedPlayer,
        comparisonValue: 100,
      });
    }
    if (resolvedPlayer) {
      return baseIntent(normalized, {
        intent: 'VERIFY_PLAYER_RUNS',
        player: resolvedPlayer,
        comparisonValue: normalized.comparisonNumberHint,
      });
    }
    const team = detectTeamReference(lower);
    if (team || /\bteam\b/.test(lower)) {
      return baseIntent(normalized, {
        intent: 'VERIFY_TEAM_SCORE',
        team,
        comparisonValue: normalized.comparisonNumberHint,
      });
    }
  }

  // Multilingual & English TOP_SCORER
  if (
    /(सबसे\s+ज्यादा\s+रन|किसने\s+ज्यादा\s+रन|ఎక్కువ\s+పరుగులు)/.test(raw) ||
    /\b(top\s+scorer|highest\s+scorer|most\s+runs|highest\s+score|leading\s+scorer|batting\s+chart|sabse\s+zyada\s+runs|ekkuva\s+runs)\b/.test(
      lower,
    )
  ) {
    return baseIntent(normalized, { intent: 'TOP_SCORER' });
  }

  // Multilingual & English RUNS_REQUIRED
  if (
    /(कितने\s+रन\s+चाहिए|ఎన్ని\s+పరుగులు\s+కావాలి)/.test(raw) ||
    /\b(runs\s+(?:are\s+)?needed|runs\s+required|how\s+many\s+runs\s+(?:to\s+win|left|needed|chahiye|kavali)|kitne\s+runs\s+chahiye|enni\s+runs\s+kavali|left\s+in\s+the\s+chase)\b/.test(
      lower,
    )
  ) {
    return baseIntent(normalized, { intent: 'RUNS_REQUIRED', scope: 'CURRENT_INNINGS' });
  }

  // Required run rate & Target
  if (/\brequired\s+run\s+rate\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'REQUIRED_RUN_RATE', scope: 'CURRENT_INNINGS' });
  }
  if (/\b(chase\s+target|what\s+is\s+the\s+target|target\s+score|target)\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'TARGET', scope: 'CURRENT_INNINGS' });
  }
  if (/\b(balls\s+remaining|balls\s+left|remaining\s+balls|deliveries\s+left)\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'BALLS_REMAINING', scope: 'CURRENT_INNINGS' });
  }

  // Top wicket taker
  if (
    /\b(top\s+wicket[\s-]?taker|most\s+wickets|leading\s+(?:wicket[\s-]?taker|bowler)|highest\s+wickets)\b/.test(
      lower,
    )
  ) {
    return baseIntent(normalized, { intent: 'TOP_WICKET_TAKER' });
  }

  // Player-specific queries
  if (resolvedPlayer) {
    if (/\b(sixes|six|maximums)\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_SIXES', player: resolvedPlayer });
    }
    if (/\bfours?\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_FOURS', player: resolvedPlayer });
    }
    if (/\bstrike\s+rate\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_STRIKE_RATE', player: resolvedPlayer });
    }
    if (/\beconomy\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_ECONOMY', player: resolvedPlayer });
    }
    if (/\bwickets?\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_WICKETS', player: resolvedPlayer });
    }
    if (/\bballs?\s+faced\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_BALLS_FACED', player: resolvedPlayer });
    }
    if (/\bovers?\s+bowled\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_OVERS_BOWLED', player: resolvedPlayer });
    }
    if (/\b(dismissal|out\s+by|how\s+did\s+.*\s+get\s+out|batting\s+status)\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_DISMISSAL_STATUS', player: resolvedPlayer });
    }
    if (/\b(runs|score|scored)\b/.test(lower)) {
      return baseIntent(normalized, { intent: 'PLAYER_RUNS', player: resolvedPlayer });
    }
    return baseIntent(normalized, { intent: 'PLAYER_BATTING_SUMMARY', player: resolvedPlayer });
  }

  // Current match status/players
  if (/\b(who\s+is\s+(?:currently\s+)?bowling|current\s+bowler|present\s+bowler)\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'CURRENT_BOWLER', scope: 'CURRENT_INNINGS' });
  }
  if (
    /\b(who\s+is\s+(?:currently\s+)?batting|current\s+batters?|on\s+the\s+crease|striker)\b/.test(
      lower,
    )
  ) {
    return baseIntent(normalized, { intent: 'CURRENT_BATTERS', scope: 'CURRENT_INNINGS' });
  }
  if (/\bcurrent\s+run\s+rate\b|\brun\s+rate\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'CURRENT_RUN_RATE', scope: 'CURRENT_INNINGS' });
  }
  if (/\bpartnership\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'CURRENT_PARTNERSHIP', scope: 'CURRENT_INNINGS' });
  }
  if (/\bpowerplay\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'POWERPLAY_SCORE' });
  }
  if (/\bfall\s+of\s+wickets\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'FALL_OF_WICKETS' });
  }
  if (/\b(extras|wides|no[\s-]?balls)\b/.test(lower)) {
    if (/\bwides?\b/.test(lower)) return baseIntent(normalized, { intent: 'TOTAL_WIDES' });
    if (/\bno[\s-]?balls?\b/.test(lower))
      return baseIntent(normalized, { intent: 'TOTAL_NO_BALLS' });
    return baseIntent(normalized, { intent: 'EXTRAS_BREAKDOWN' });
  }
  if (/\b(total\s+sixes|how\s+many\s+sixes)\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'TOTAL_SIXES' });
  }
  if (/\b(total\s+fours|how\s+many\s+fours)\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'TOTAL_FOURS' });
  }
  if (/\b(last\s+ball|previous\s+delivery|latest\s+delivery|latest\s+ball)\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'LAST_BALL', scope: 'CURRENT_INNINGS' });
  }

  const lastNOversMatch = /\blast\s+(\d+)\s+overs\b/.exec(lower);
  if (lastNOversMatch?.[1]) {
    return baseIntent(normalized, {
      intent: 'LAST_N_OVERS',
      count: Math.min(20, Math.max(1, Number(lastNOversMatch[1]))),
      scope: 'CURRENT_INNINGS',
    });
  }
  if (/\blast\s+five\s+overs\b/.test(lower)) {
    return baseIntent(normalized, {
      intent: 'LAST_N_OVERS',
      count: 5,
      scope: 'CURRENT_INNINGS',
    });
  }

  if (/\b(last\s+over|previous\s+over|latest\s+over)\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'LAST_OVER', scope: 'CURRENT_INNINGS' });
  }

  const specificOverMatch = /\bover\s+(\d{1,2})\b/.exec(lower);
  if (specificOverMatch?.[1]) {
    return baseIntent(normalized, {
      intent: 'SPECIFIC_OVER',
      over: Number(specificOverMatch[1]),
      scope: 'SPECIFIC_OVER',
    });
  }

  if (/\b(score\s+after\s+(\d{1,2})\s+overs?|after\s+(\d{1,2})\s+overs?)\b/.test(lower)) {
    const m = /after\s+(\d{1,2})\s+overs?/.exec(lower);
    return baseIntent(normalized, {
      intent: 'SCORE_AFTER_OVERS',
      over: m?.[1] ? Number(m[1]) : null,
      scope: 'CURRENT_INNINGS',
    });
  }

  if (
    /\b(previous\s+match|last\s+match)\b.*\b(win|won|result|winner)\b|\bwho\s+won\s+the\s+previous\s+match\b/.test(
      lower,
    )
  ) {
    return baseIntent(normalized, { intent: 'PREVIOUS_MATCH_RESULT', scope: 'PREVIOUS_MATCH' });
  }
  if (/\b(match\s+result|who\s+won)\b/.test(lower)) {
    return baseIntent(normalized, { intent: 'MATCH_RESULT', scope: 'CURRENT_MATCH' });
  }

  if (
    /\b(current\s+score|what\s+is\s+the\s+score|match\s+score|live\s+score|score\s+right\s+now)\b/.test(
      lower,
    ) ||
    /\bscore\b$/.test(lower)
  ) {
    return baseIntent(normalized, { intent: 'CURRENT_SCORE', scope: 'CURRENT_INNINGS' });
  }

  if (normalized.hasPronounReference && !context?.lastPlayerName) {
    return baseIntent(normalized, { intent: 'CLARIFICATION_REQUIRED', followUp: true });
  }

  return null;
}
