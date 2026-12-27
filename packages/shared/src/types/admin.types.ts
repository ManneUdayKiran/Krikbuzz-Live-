import type { PredictionBucket, UserRole } from './index.js';
import type { RealtimeMetricsSnapshot } from './websocket.types.js';

export type AdminTimeRange = '1h' | '24h' | '7d';

export type AdminHealthStatus = 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';

export interface AdminPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminOverviewKpis {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  activeMatches: number;
  totalDeliveriesLogged: number;
  totalChatMessages: number;
  blockedMessages: number;
  totalPredictions: number;
  activeWebSocketConnections: number;
  aiCommentaryCoveragePct: number;
}

export interface AdminServiceHealthSnapshot {
  database: { status: AdminHealthStatus; detail: string };
  redis: { status: AdminHealthStatus; detail: string };
  websocket: { status: AdminHealthStatus; activeInstances: number; totalConnections: number };
  simulator: {
    status: AdminHealthStatus;
    lastBallAt: string | null;
    lagSeconds: number | null;
    heartbeatAt: string | null;
    note: string;
  };
  worker: {
    status: AdminHealthStatus;
    heartbeatAt: string | null;
    pendingOutboxCount: number;
    failedOutboxCount: number;
    note: string;
  };
  ai: {
    status: AdminHealthStatus;
    groqConfigured: boolean;
    fallbackRatePct: number;
  };
}

export interface AdminLiveMatchSummary {
  id: string;
  title: string;
  isDemo: boolean;
  status: 'scheduled' | 'live' | 'completed';
  currentSeq: number;
  cycleNumber: number;
  inningsNumber: number;
  battingTeam: { id: string; name: string; shortName: string } | null;
  bowlingTeam: { id: string; name: string; shortName: string } | null;
  score: { runs: number; wickets: number; overs: string; runRate: number } | null;
  lastBallAt: string | null;
  simulatorLagSeconds: number | null;
  totalChatMessages: number;
  totalPredictions: number;
}

export interface AdminTimeSeriesPoint {
  bucket: string;
  label: string;
  balls: number;
  chats: number;
  blockedChats: number;
  predictions: number;
  aiQuestions: number;
  aiCompletedCommentary: number;
  aiFallbackCommentary: number;
}

export interface AdminRecentActivityItem {
  id: string;
  kind: 'AUDIT' | 'CYCLE' | 'MODERATION' | 'SUMMARY';
  title: string;
  detail: string;
  status: string;
  actorName: string | null;
  createdAt: string;
}

export interface AdminOverviewResponse {
  range: AdminTimeRange;
  kpis: AdminOverviewKpis;
  health: AdminServiceHealthSnapshot;
  liveMatch: AdminLiveMatchSummary | null;
  analyticsSeries: AdminTimeSeriesPoint[];
  recentActivity: AdminRecentActivityItem[];
  generatedAt: string;
}

export interface AdminMatchesResponse {
  matches: AdminLiveMatchSummary[];
  simulatorHealth: AdminServiceHealthSnapshot['simulator'];
  generatedAt: string;
}

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  predictionCount: number;
  chatMessageCount: number;
  totalPoints: number;
}

export interface AdminUsersListResponse {
  kpis: {
    totalUsers: number;
    activeFans: number;
    suspendedAccounts: number;
    adminCount: number;
  };
  users: AdminUserSummary[];
  pagination: AdminPaginationMeta;
}

export interface AdminUserDetailResponse {
  user: AdminUserSummary & {
    scoredPredictions: number;
    correctPredictions: number;
    accuracyPct: number;
    recentPredictions: Array<{
      id: string;
      matchId: string;
      cycleNumber: number;
      inningsNumber: number;
      overNumber: number;
      bucket: PredictionBucket;
      status: string;
      pointsAwarded: number;
      createdAt: string;
    }>;
    recentChats: Array<{
      id: string;
      matchId: string;
      chatSeq: number;
      text: string;
      moderationStatus: string;
      deletedAt: string | null;
      hiddenReason: string | null;
      createdAt: string;
    }>;
    recentAuditActions: Array<{
      id: string;
      action: string;
      reason: string | null;
      adminName: string;
      createdAt: string;
    }>;
  };
}

export interface AdminUpdateUserStatusRequest {
  isActive: boolean;
  reason?: string;
}

export interface AdminUpdateUserStatusResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    isActive: boolean;
    updatedAt: string;
  };
  auditLogId: string;
}

export interface AdminChatMessageItem {
  id: string;
  matchId: string;
  chatSeq: number;
  text: string;
  moderationStatus: string;
  moderationCategory: string | null;
  isHidden: boolean;
  hiddenAt: string | null;
  hiddenReason: string | null;
  hiddenByAdminName: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    isActive: boolean;
  };
}

export interface AdminChatMessagesResponse {
  messages: AdminChatMessageItem[];
  pagination: AdminPaginationMeta;
}

export interface AdminChatModerationResponse {
  kpis: {
    totalVisibleMessages: number;
    hiddenMessages: number;
    moderationRequests: number;
    approvedModeration: number;
    blockedModeration: number;
    rateLimitedAttempts: number;
    moderationFailures: number;
    avgLatencyMs: number;
  };
  categoryBreakdown: Array<{ category: string; count: number }>;
  processMetricsNote: string;
}

export interface AdminHideChatMessageRequest {
  reason: string;
}

export interface AdminHideChatMessageResponse {
  message: {
    id: string;
    matchId: string;
    isHidden: boolean;
    hiddenAt: string;
    hiddenReason: string;
  };
  auditLogId: string;
}

export interface AdminPredictionsOverviewResponse {
  matchId: string;
  kpis: {
    totalPredictions: number;
    submittedCount: number;
    lockedCount: number;
    scoredCount: number;
    voidCount: number;
    exactHits: number;
    adjacentHits: number;
    totalPointsAwarded: number;
    activePredictors: number;
  };
  bucketDistribution: Array<{ bucket: PredictionBucket; count: number }>;
  leaderboard: Array<{
    rank: number;
    userId: string;
    userName: string;
    totalPoints: number;
    scoredPredictions: number;
    exactHits: number;
    adjacentHits: number;
    accuracyPct: number;
  }>;
}

export interface AdminPredictionRow {
  id: string;
  matchId: string;
  cycleNumber: number;
  inningsNumber: number;
  overNumber: number;
  bucket: PredictionBucket;
  actualBucket: PredictionBucket | null;
  actualRuns: number | null;
  status: string;
  pointsAwarded: number;
  user: {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
  };
  createdAt: string;
  scoredAt: string | null;
}

export interface AdminPredictionsListResponse {
  predictions: AdminPredictionRow[];
  pagination: AdminPaginationMeta;
}

export interface AdminOversListResponse {
  matchId: string;
  cycleNumber: number;
  overs: Array<{
    overId: string;
    inningsNumber: number;
    overNumber: number;
    status: string;
    totalRuns: number;
    wickets: number;
    legalBalls: number;
    actualBucket: PredictionBucket | null;
    predictionCount: number;
    predictionsScoredAt: string | null;
  }>;
}

export interface AdminInstanceSnapshot {
  instanceId: string;
  processGenerationId: string;
  hostname: string;
  pid: number;
  uptimeSeconds: number;
  redisConnected: boolean;
  updatedAt: string;
  metrics: RealtimeMetricsSnapshot;
}

export interface AdminRealtimeMetricsResponse extends RealtimeMetricsSnapshot {
  instanceId: string;
  aggregationMode: 'redis-multi-instance' | 'single-instance-fallback';
  activeInstanceCount: number;
  instances: AdminInstanceSnapshot[];
  matches: Record<string, { lastCommittedSeq: number; lastBroadcastSeq: number }>;
}

export interface AdminAskOverviewMetrics {
  persistedTotals: {
    totalQuestions: number;
    answeredCount: number;
    unsupportedCount: number;
    clarificationCount: number;
    guardrailFailedCount: number;
    providerFailedCount: number;
    rateLimitedCount: number;
    groqCount: number;
    fallbackCount: number;
    cacheCount: number;
    avgLatencyMs: number;
    totalInputTokens: number;
    totalOutputTokens: number;
  };
  intentBreakdown: Array<{ intent: string; count: number }>;
  processMetricsNote: string;
  inMemoryProcessStats: Record<string, unknown>;
}

export interface AdminAuditLogEntry {
  id: string;
  adminId: string;
  adminName: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  status: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminAuditLogsResponse {
  logs: AdminAuditLogEntry[];
  pagination: AdminPaginationMeta;
}
