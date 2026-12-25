import type { COMMENTARY_SOURCES, COMMENTARY_STATUSES } from '../constants/index.js';

export type CommentaryStatusType = (typeof COMMENTARY_STATUSES)[number];
export type CommentarySourceType = (typeof COMMENTARY_SOURCES)[number];

export interface CommentaryItemDto {
  seq: number;
  ballId?: string;
  matchId: string;
  cycle: number;
  innings: number;
  text: string;
  version: number;
  source: CommentarySourceType;
  status: CommentaryStatusType;
  model: string | null;
  generatedAt: string | null;
}

export interface CommentaryRangeResponse {
  matchId: string;
  commentaries: CommentaryItemDto[];
}

export interface CommentaryCoverageStats {
  totalCommittedDeliveries: number;
  aiCompletedCount: number;
  fallbackCount: number;
  pendingCount: number;
  processingCount: number;
  failedCount: number;
  aiCoveragePct: number;
  overallAvailabilityPct: number;
  matureDeliveries: number;
  matureAiCoveragePct: number;
}

export interface CommentaryAdminMetricsResponse {
  model: string;
  enabled: boolean;
  providerConfigured: boolean;
  coverage: {
    overall: CommentaryCoverageStats;
    demoMatch: CommentaryCoverageStats | null;
    currentCycle: CommentaryCoverageStats | null;
  };
  operations: {
    totalRequests: number;
    enqueuedJobs: number;
    succeededAiLines: number;
    fallbackLines: number;
    failedJobs: number;
    retryAttempts: number;
    validationFailures: number;
    providerTimeouts: number;
    rateLimitResponses: number;
    recoveryCount: number;
    circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
    queueDepth: number | null;
    oldestPendingAgeMs: number | null;
    averageProviderLatencyMs: number;
    p50ProviderLatencyMs: number;
    p95ProviderLatencyMs: number;
    p99ProviderLatencyMs: number;
    averageDeliveryToCommentaryMs: number;
    totalInputTokens: number;
    totalOutputTokens: number;
  };
  note: string;
}
