import type {
  AdminAskOverviewMetrics,
  AdminAuditLogsResponse,
  AdminChatMessagesResponse,
  AdminChatModerationResponse,
  AdminHideChatMessageResponse,
  AdminMatchesResponse,
  AdminOversListResponse,
  AdminOverviewResponse,
  AdminPredictionsListResponse,
  AdminPredictionsOverviewResponse,
  AdminRealtimeMetricsResponse,
  AdminTimeRange,
  AdminUpdateUserStatusResponse,
  AdminUserDetailResponse,
  AdminUsersListResponse,
  CommentaryAdminMetricsResponse,
  PushAdminMetricsResponse,
  SummaryAdminMetricsResponse,
} from '@krikbuzz/shared';
import { apiClient, extractApiErrorMessage } from './apiClient';

export async function fetchAdminOverview(
  range: AdminTimeRange = '24h',
): Promise<AdminOverviewResponse> {
  try {
    const res = await apiClient.get<AdminOverviewResponse>('/admin/overview', {
      params: { range },
    });
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load admin overview'));
  }
}

export async function fetchAdminMatches(): Promise<AdminMatchesResponse> {
  try {
    const res = await apiClient.get<AdminMatchesResponse>('/admin/matches');
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load admin matches'));
  }
}

export async function triggerManualBallSimulation(matchId: string): Promise<{
  ball: { seq: number; commentary?: string | null };
  score: { runs: number; wickets: number; overs: string };
}> {
  try {
    const res = await apiClient.post(`/matches/${encodeURIComponent(matchId)}/simulate`);
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to trigger manual ball simulation'));
  }
}

export async function fetchAdminUsers(params: {
  page: number;
  limit: number;
  search?: string;
  role?: 'all' | 'fan' | 'admin';
  status?: 'all' | 'active' | 'suspended';
  sortBy?: 'createdAt' | 'lastLoginAt' | 'name' | 'predictions' | 'chats';
  sortDir?: 'asc' | 'desc';
}): Promise<AdminUsersListResponse> {
  try {
    const res = await apiClient.get<AdminUsersListResponse>('/admin/users', { params });
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load users list'));
  }
}

export async function fetchAdminUserDetail(userId: string): Promise<AdminUserDetailResponse> {
  try {
    const res = await apiClient.get<AdminUserDetailResponse>(
      `/admin/users/${encodeURIComponent(userId)}`,
    );
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load user details'));
  }
}

export async function updateAdminUserStatus(
  userId: string,
  payload: { isActive: boolean; reason?: string },
): Promise<AdminUpdateUserStatusResponse> {
  try {
    const res = await apiClient.patch<AdminUpdateUserStatusResponse>(
      `/admin/users/${encodeURIComponent(userId)}/status`,
      payload,
    );
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to update user status'));
  }
}

export async function fetchAdminChatMessages(params: {
  page: number;
  limit: number;
  matchId?: string;
  visibility?: 'all' | 'visible' | 'hidden';
  search?: string;
  userId?: string;
}): Promise<AdminChatMessagesResponse> {
  try {
    const res = await apiClient.get<AdminChatMessagesResponse>('/admin/chat/messages', { params });
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load chat messages'));
  }
}

export async function fetchAdminChatModeration(): Promise<AdminChatModerationResponse> {
  try {
    const res = await apiClient.get<AdminChatModerationResponse>('/admin/chat/moderation');
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load chat moderation metrics'));
  }
}

export async function hideAdminChatMessage(
  messageId: string,
  reason: string,
): Promise<AdminHideChatMessageResponse> {
  try {
    const res = await apiClient.patch<AdminHideChatMessageResponse>(
      `/admin/chat/messages/${encodeURIComponent(messageId)}/hide`,
      { reason },
    );
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to hide chat message'));
  }
}

export async function fetchAdminPredictionsOverview(
  matchId = 'demo',
  cycle?: number,
): Promise<AdminPredictionsOverviewResponse> {
  try {
    const res = await apiClient.get<AdminPredictionsOverviewResponse>(
      '/admin/predictions/overview',
      { params: { matchId, ...(cycle ? { cycle } : {}) } },
    );
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load predictions overview'));
  }
}

export async function fetchAdminPredictionsList(params: {
  matchId?: string;
  cycle?: number;
  innings?: number;
  over?: number;
  status?: 'all' | 'SUBMITTED' | 'LOCKED' | 'SCORED' | 'VOID';
  bucket?: 'all' | '0-5' | '6-10' | '11+';
  search?: string;
  page: number;
  limit: number;
}): Promise<AdminPredictionsListResponse> {
  try {
    const res = await apiClient.get<AdminPredictionsListResponse>('/admin/predictions', { params });
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load predictions list'));
  }
}

export async function fetchAdminOversList(
  matchId = 'demo',
  cycle?: number,
): Promise<AdminOversListResponse> {
  try {
    const res = await apiClient.get<AdminOversListResponse>('/admin/predictions/overs', {
      params: { matchId, ...(cycle ? { cycle } : {}) },
    });
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load over breakdown'));
  }
}

export async function fetchAdminRealtimeMetrics(): Promise<AdminRealtimeMetricsResponse> {
  try {
    const res = await apiClient.get<AdminRealtimeMetricsResponse>('/admin/realtime/metrics');
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load real-time metrics'));
  }
}

export async function fetchAdminCommentaryMetrics(): Promise<CommentaryAdminMetricsResponse> {
  try {
    const res = await apiClient.get<CommentaryAdminMetricsResponse>('/admin/ai/commentary/metrics');
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load AI commentary metrics'));
  }
}

export async function fetchAdminAskMetrics(): Promise<
  AdminAskOverviewMetrics & Record<string, unknown>
> {
  try {
    const res = await apiClient.get<AdminAskOverviewMetrics & Record<string, unknown>>(
      '/admin/ai/ask/metrics',
    );
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load Ask the Match metrics'));
  }
}

export async function fetchAdminSummaryMetrics(): Promise<SummaryAdminMetricsResponse> {
  try {
    const res = await apiClient.get<SummaryAdminMetricsResponse>('/admin/ai/summary/metrics');
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load innings summary metrics'));
  }
}

export async function fetchAdminPushMetrics(): Promise<PushAdminMetricsResponse> {
  try {
    const res = await apiClient.get<PushAdminMetricsResponse>('/admin/push/metrics');
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load push notification metrics'));
  }
}

export async function fetchAdminAuditLogs(params: {
  page: number;
  limit: number;
  action?: string;
  targetType?: string;
}): Promise<AdminAuditLogsResponse> {
  try {
    const res = await apiClient.get<AdminAuditLogsResponse>('/admin/audit-logs', { params });
    return res.data;
  } catch (err) {
    throw new Error(extractApiErrorMessage(err, 'Failed to load audit logs'));
  }
}
