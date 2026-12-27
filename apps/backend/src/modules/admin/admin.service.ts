import {
  AdminRepositoryError,
  checkDatabaseHealth,
  getAdminAskOverview,
  getAdminAuditLogs,
  getAdminChatMessages,
  getAdminChatModerationStats,
  getAdminMatchSummaries,
  getAdminOversList,
  getAdminOverviewDbData,
  getAdminPredictionsList,
  getAdminPredictionsOverview,
  getAdminUserDetail,
  getAdminUsersList,
  hideChatMessageTransactional,
  updateUserActiveStatusTransactional,
} from '@krikbuzz/database';
import type {
  AdminAskOverviewMetrics,
  AdminAuditLogsResponse,
  AdminChatMessagesResponse,
  AdminChatModerationResponse,
  AdminHealthStatus,
  AdminHideChatMessageResponse,
  AdminMatchesResponse,
  AdminOversListResponse,
  AdminOverviewResponse,
  AdminPredictionsListResponse,
  AdminPredictionsOverviewResponse,
  AdminRealtimeMetricsResponse,
  AdminServiceHealthSnapshot,
  AdminTimeRange,
  AdminUpdateUserStatusResponse,
  AdminUserDetailResponse,
  AdminUsersListResponse,
} from '@krikbuzz/shared';
import { getEnv } from '../../config/env.js';
import { checkRedisHealth } from '../../services/redis.js';
import { AppError } from '../../utils/AppError.js';
import type { WebSocketMetricsCollector } from '../../websocket/websocket-metrics.js';
import { askMetrics } from '../ask/ask.metrics.js';
import {
  readAggregatedRealtimeMetrics,
  readServiceHeartbeat,
} from './instance-metrics.publisher.js';

export class AdminService {
  private mapError(err: unknown): never {
    if (err instanceof AdminRepositoryError) {
      throw new AppError(err.statusCode, err.code, err.message);
    }
    throw err;
  }

  private deriveSimulatorHealth(
    matches: Awaited<ReturnType<typeof getAdminMatchSummaries>>,
    heartbeatAt: string | null,
  ): AdminServiceHealthSnapshot['simulator'] {
    const demo = matches.find((m) => m.isDemo) ?? matches[0] ?? null;
    const lastBallAt = demo?.lastBallAt ?? null;
    const lagSeconds = demo?.simulatorLagSeconds ?? null;

    let status: AdminHealthStatus = 'UNKNOWN';
    let note = 'Waiting for initial match deliveries.';

    if (lagSeconds !== null) {
      if (lagSeconds <= 8) {
        status = 'HEALTHY';
        note = `Continuously generating deliveries (last ball ${lagSeconds}s ago).`;
      } else if (lagSeconds <= 30) {
        status = 'DEGRADED';
        note = `Last ball recorded ${lagSeconds}s ago; simulator may be under load or restarting.`;
      } else {
        status = 'DOWN';
        note = `No committed deliveries in the last ${lagSeconds}s.`;
      }
    }

    return {
      status,
      lastBallAt,
      lagSeconds,
      heartbeatAt,
      note,
    };
  }

  public async getOverview(
    range: AdminTimeRange,
    wsMetrics: WebSocketMetricsCollector,
  ): Promise<AdminOverviewResponse> {
    try {
      const env = getEnv();
      const [dbHealthy, redisHealthy, dbData, realtime, workerHeartbeat, simHeartbeat] =
        await Promise.all([
          checkDatabaseHealth().catch(() => false),
          checkRedisHealth().catch(() => false),
          getAdminOverviewDbData(range),
          readAggregatedRealtimeMetrics(wsMetrics),
          readServiceHeartbeat('worker'),
          readServiceHeartbeat('simulator'),
        ]);

      const simulatorHealth = this.deriveSimulatorHealth(
        dbData.matches,
        simHeartbeat?.updatedAt ?? null,
      );

      let workerStatus: AdminHealthStatus = 'UNKNOWN';
      let workerNote = 'Worker heartbeat not detected in Redis.';
      if (workerHeartbeat) {
        workerStatus = dbData.outboxStats.failed > 10 ? 'DEGRADED' : 'HEALTHY';
        workerNote = `Worker ${workerHeartbeat.instanceId} active (${dbData.outboxStats.pending} pending outbox).`;
      } else if (dbData.outboxStats.pending > 25 || dbData.outboxStats.failed > 0) {
        workerStatus = 'DEGRADED';
        workerNote = `${dbData.outboxStats.pending} pending / ${dbData.outboxStats.failed} failed outbox events without active worker heartbeat.`;
      }

      const fallbackRatePct =
        dbData.aiBallStats.total > 0
          ? Number(((dbData.aiBallStats.fallback / dbData.aiBallStats.total) * 100).toFixed(1))
          : 0;

      const aiStatus: AdminHealthStatus = !env.GROQ_API_KEY
        ? 'DEGRADED'
        : fallbackRatePct > 25
          ? 'DEGRADED'
          : 'HEALTHY';

      const health: AdminServiceHealthSnapshot = {
        database: {
          status: dbHealthy ? 'HEALTHY' : 'DOWN',
          detail: dbHealthy ? 'PostgreSQL reachable' : 'Database health check failed',
        },
        redis: {
          status: redisHealthy ? 'HEALTHY' : 'DOWN',
          detail: redisHealthy ? 'Redis Pub/Sub & cache connected' : 'Redis unreachable',
        },
        websocket: {
          status: redisHealthy ? 'HEALTHY' : 'DEGRADED',
          activeInstances: realtime.activeInstanceCount,
          totalConnections: realtime.totalActiveConnections,
        },
        simulator: simulatorHealth,
        worker: {
          status: workerStatus,
          heartbeatAt: workerHeartbeat?.updatedAt ?? null,
          pendingOutboxCount: dbData.outboxStats.pending,
          failedOutboxCount: dbData.outboxStats.failed,
          note: workerNote,
        },
        ai: {
          status: aiStatus,
          groqConfigured: Boolean(env.GROQ_API_KEY),
          fallbackRatePct,
        },
      };

      const liveMatch =
        dbData.matches.find((m) => m.isDemo) ??
        dbData.matches.find((m) => m.status === 'live') ??
        dbData.matches[0] ??
        null;

      return {
        range,
        kpis: {
          ...dbData.kpis,
          activeWebSocketConnections: realtime.totalActiveConnections,
        },
        health,
        liveMatch,
        analyticsSeries: dbData.analyticsSeries,
        recentActivity: dbData.recentActivity,
        generatedAt: new Date().toISOString(),
      };
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getMatches(): Promise<AdminMatchesResponse> {
    try {
      const [matches, simHeartbeat] = await Promise.all([
        getAdminMatchSummaries(),
        readServiceHeartbeat('simulator'),
      ]);
      return {
        matches,
        simulatorHealth: this.deriveSimulatorHealth(matches, simHeartbeat?.updatedAt ?? null),
        generatedAt: new Date().toISOString(),
      };
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getUsers(params: {
    page: number;
    limit: number;
    search?: string;
    role: 'all' | 'fan' | 'admin';
    status: 'all' | 'active' | 'suspended';
    sortBy: 'createdAt' | 'lastLoginAt' | 'name' | 'predictions' | 'chats';
    sortDir: 'asc' | 'desc';
  }): Promise<AdminUsersListResponse> {
    try {
      return await getAdminUsersList(params);
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getUserDetail(userId: string): Promise<AdminUserDetailResponse> {
    try {
      return await getAdminUserDetail(userId);
    } catch (err) {
      this.mapError(err);
    }
  }

  public async updateUserStatus(params: {
    targetUserId: string;
    adminId: string;
    isActive: boolean;
    reason?: string;
  }): Promise<AdminUpdateUserStatusResponse> {
    try {
      return await updateUserActiveStatusTransactional(params);
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getChatMessages(params: {
    page: number;
    limit: number;
    matchId?: string;
    visibility: 'all' | 'visible' | 'hidden';
    search?: string;
    userId?: string;
  }): Promise<AdminChatMessagesResponse> {
    try {
      return await getAdminChatMessages(params);
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getChatModerationOverview(): Promise<AdminChatModerationResponse> {
    try {
      return await getAdminChatModerationStats();
    } catch (err) {
      this.mapError(err);
    }
  }

  public async hideChatMessage(params: {
    messageId: string;
    adminId: string;
    reason: string;
  }): Promise<AdminHideChatMessageResponse> {
    try {
      return await hideChatMessageTransactional(params);
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getPredictionsOverview(
    matchId: string,
    cycle?: number,
  ): Promise<AdminPredictionsOverviewResponse> {
    try {
      return await getAdminPredictionsOverview(matchId, cycle);
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getPredictionsList(params: {
    matchId: string;
    cycle?: number;
    innings?: number;
    over?: number;
    status: 'all' | 'SUBMITTED' | 'LOCKED' | 'SCORED' | 'VOID';
    bucket: 'all' | '0-5' | '6-10' | '11+';
    search?: string;
    page: number;
    limit: number;
  }): Promise<AdminPredictionsListResponse> {
    try {
      return await getAdminPredictionsList(params);
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getOversList(matchId: string, cycle?: number): Promise<AdminOversListResponse> {
    try {
      return await getAdminOversList(matchId, cycle);
    } catch (err) {
      this.mapError(err);
    }
  }

  public async getRealtimeMetrics(
    wsMetrics: WebSocketMetricsCollector,
  ): Promise<AdminRealtimeMetricsResponse> {
    return readAggregatedRealtimeMetrics(wsMetrics);
  }

  public async getAskOverview(): Promise<
    AdminAskOverviewMetrics & ReturnType<typeof askMetrics.getSnapshot>
  > {
    const processSnap = askMetrics.getSnapshot();
    const overview = await getAdminAskOverview(processSnap as unknown as Record<string, unknown>);
    return {
      ...processSnap,
      ...overview,
    };
  }

  public async getAuditLogs(params: {
    page: number;
    limit: number;
    action?: string;
    adminId?: string;
    targetType?: string;
    dateFrom?: Date;
    dateTo?: Date;
  }): Promise<AdminAuditLogsResponse> {
    try {
      return await getAdminAuditLogs(params);
    } catch (err) {
      this.mapError(err);
    }
  }
}

export const adminService = new AdminService();
