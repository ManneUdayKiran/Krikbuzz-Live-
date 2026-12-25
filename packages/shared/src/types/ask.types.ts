import type { ASK_INTENTS, ASK_LANGUAGES, ASK_SCOPES } from '../constants/index.js';

export type AskIntent = (typeof ASK_INTENTS)[number];
export type AskScope = (typeof ASK_SCOPES)[number];
export type AskLanguage = (typeof ASK_LANGUAGES)[number];

export type AskAnswerType = 'verified' | 'refusal' | 'clarification' | 'no_data' | 'projection';

export interface AskStructuredIntent {
  intent: AskIntent;
  scope: AskScope;
  player: string | null;
  secondPlayer: string | null;
  team: string | null;
  innings: number | null;
  over: number | null;
  count: number | null;
  wicketNumber: number | null;
  comparisonValue: number | null;
  language: AskLanguage;
  followUp: boolean;
}

export interface AskClarificationOption {
  kind: 'player' | 'team' | 'innings' | 'metric' | 'over';
  label: string;
  suggestedQuestion: string;
}

export interface AskEvidence {
  source: string;
  cycle: number;
  snapshotSeq: number;
  scope: string;
  statistic: string;
  intent: AskIntent;
  answerType: AskAnswerType;
  oversLabel?: string;
  classificationSource: 'groq' | 'fallback' | 'intent_cache' | 'answer_cache' | 'guard';
  updatedAt: string;
}

export interface AskQuestionRequest {
  question: string;
  conversationId?: string;
}

export interface AskQuestionResponse {
  answer: string;
  conversationId?: string;
  evidence?: AskEvidence;
  followUpSuggestions?: string[];
  clarificationOptions?: AskClarificationOption[];
}

export interface AskAdminMetricsResponse {
  totalQuestions: number;
  supportedQuestions: number;
  unsupportedQuestions: number;
  clarificationRequests: number;
  llmClassifiedQuestions: number;
  deterministicFallbackQuestions: number;
  intentCacheHits: number;
  answerCacheHits: number;
  classificationErrors: number;
  invalidStructuredOutputs: number;
  entityResolutionFailures: number;
  databaseToolFailures: number;
  numericalValidationFailures: number;
  providerTimeouts: number;
  rateLimitedRequests: number;
  successfulVerifiedAnswers: number;
  averageLatencyMs: number;
  p95LatencyMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
}
