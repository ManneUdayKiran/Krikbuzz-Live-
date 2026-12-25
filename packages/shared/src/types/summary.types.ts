import type { SUMMARY_SOURCES, SUMMARY_STATUSES } from '../constants/index.js';

export type SummaryStatusValue = (typeof SUMMARY_STATUSES)[number];
export type SummarySourceValue = (typeof SUMMARY_SOURCES)[number];

export interface InningsSummaryScoreDto {
  runs: number;
  wickets: number;
  overs: string;
}

export interface InningsSummaryDto {
  matchId: string;
  cycle: number;
  innings: number;
  inningsId: string;
  team: string;
  teamShortName?: string;
  bowlingTeam?: string;
  score: InningsSummaryScoreDto;
  summary: string | null;
  highlights: string[];
  source: SummarySourceValue | null;
  status: SummaryStatusValue;
  version: number;
  sourceSeq: number | null;
  model: string | null;
  generatedAt: string | null;
  message?: string;
}

export interface InningsSummaryListResponse {
  matchId: string;
  summaries: InningsSummaryDto[];
  total: number;
}

export interface SummaryAdminMetricsResponse {
  totalCompletedInnings: number;
  totalSummaryRecords: number;
  completedAiSummaries: number;
  fallbackSummaries: number;
  pendingSummaries: number;
  processingSummaries: number;
  failedSummaries: number;
  threeHighlightComplianceRate: number;
  aiCoverageRatio: number;
  runtime: {
    requestedCount: number;
    succeededAiCount: number;
    fallbackCount: number;
    validationFailures: number;
    duplicateSuppressions: number;
    recoveryRuns: number;
    backfillCount: number;
    averageLatencyMs: number;
    p95LatencyMs: number;
    totalInputTokens: number;
    totalOutputTokens: number;
  };
}
