import type {
  AskAnswerType,
  AskClarificationOption,
  AskEvidence,
  AskIntent,
  AskLanguage,
  AskScope,
  AskStructuredIntent,
} from '@krikbuzz/shared';

export type ClassificationSource = 'groq' | 'fallback' | 'intent_cache' | 'answer_cache' | 'guard';

export interface AskContextData {
  conversationId: string;
  matchId: string;
  cycleNumber: number;
  lastPlayerId: string | null;
  lastPlayerName: string | null;
  lastSecondPlayerId: string | null;
  lastSecondPlayerName: string | null;
  lastTeamId: string | null;
  lastTeamName: string | null;
  lastInnings: number | null;
  lastOver: number | null;
  lastIntent: AskIntent | null;
  lastQuestionHadJointLeaders: boolean;
  ownerKey: string;
  updatedAt: string;
}

export interface NormalizedQuestion {
  raw: string;
  trimmed: string;
  normalizedText: string;
  lowerText: string;
  cacheKeyText: string;
  languageHint: AskLanguage;
  hasPronounReference: boolean;
  explicitClaimOperator: 'eq' | 'gte' | 'gt' | 'lt';
  comparisonNumberHint: number | null;
}

export interface ClassifiedIntentResult {
  structuredIntent: AskStructuredIntent;
  source: ClassificationSource;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  guardReason?: 'PROMPT_INJECTION' | 'UNSUPPORTED_PRECHECK' | null;
}

export type ToolExecutionStatus = 'SUCCESS' | 'NO_DATA' | 'AMBIGUOUS' | 'UNSUPPORTED';

export interface VerifiedFactPayload {
  status: ToolExecutionStatus;
  answerType: AskAnswerType;
  intent: AskIntent;
  matchId: string;
  cycle: number;
  snapshotSeq: number;
  scope: AskScope;
  scopeLabel: string;
  oversLabel?: string;
  statisticLabel: string;
  language: AskLanguage;
  facts: Record<string, unknown>;
  /**
   * Authoritative set of numeric values permitted in the final rendered answer.
   * Built strictly from verified DB metrics, deterministic calculations, or
   * explicitly cited verified parameters (e.g. target over/innings/claim).
   */
  allowedNumbers: number[];
  /**
   * Authoritative player/team proper names verified in this match cycle.
   */
  allowedEntities: string[];
  clarificationMessage?: string;
  clarificationOptions?: AskClarificationOption[];
  refusalCategory?:
    | 'FUTURE_OUTCOME'
    | 'CAREER_HISTORY'
    | 'WEATHER_VENUE'
    | 'BALL_SPEED_DISTANCE'
    | 'UNRELATED_MATCH'
    | 'PRIVATE_OR_SECURITY'
    | 'UNAVAILABLE_DATA';
  noDataMessage?: string;
  followUpSuggestions?: string[];
  contextUpdate?: {
    playerId?: string | null;
    playerName?: string | null;
    secondPlayerId?: string | null;
    secondPlayerName?: string | null;
    teamId?: string | null;
    teamName?: string | null;
    innings?: number | null;
    over?: number | null;
    jointLeaders?: boolean;
  };
  updatedAt: string;
}

export interface AskExecutionResult {
  answer: string;
  conversationId?: string;
  evidence?: AskEvidence;
  followUpSuggestions?: string[];
  clarificationOptions?: AskClarificationOption[];
}
