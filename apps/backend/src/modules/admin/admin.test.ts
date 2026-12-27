import crypto from 'node:crypto';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  adminHideChatMessageBodySchema,
  adminUpdateUserStatusBodySchema,
  adminUsersQuerySchema,
  parseRealtimeMatchEvent,
} from '@krikbuzz/shared';
import { createApp } from '../../app.js';
import { createAuthenticateMiddleware } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { TokenService } from '../../services/token.service.js';
import { WebSocketMetricsCollector } from '../../websocket/websocket-metrics.js';
import { aggregateInstanceSnapshots } from './instance-metrics.publisher.js';
import { AdminService } from './admin.service.js';
import { createAdminRealtimeRouter } from './realtime-metrics.routes.js';

const TEST_JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Module 13 Backend Admin Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Shared Admin Validation Schemas', () => {
    it('enforces suspension reason when isActive=false', () => {
      const bad = adminUpdateUserStatusBodySchema.safeParse({ isActive: false, reason: 'no' });
      expect(bad.success).toBe(false);

      const good = adminUpdateUserStatusBodySchema.safeParse({
        isActive: false,
        reason: 'Repeated abusive chat',
      });
      expect(good.success).toBe(true);

      const reactivate = adminUpdateUserStatusBodySchema.safeParse({ isActive: true });
      expect(reactivate.success).toBe(true);
    });

    it('enforces moderation reason for hiding chat messages', () => {
      expect(adminHideChatMessageBodySchema.safeParse({ reason: 'ab' }).success).toBe(false);
      expect(
        adminHideChatMessageBodySchema.safeParse({ reason: 'Spam link violation' }).success,
      ).toBe(true);
    });

    it('parses user pagination filters safely', () => {
      const parsed = adminUsersQuerySchema.parse({
        page: '2',
        limit: '25',
        role: 'fan',
        status: 'suspended',
      });
      expect(parsed.page).toBe(2);
      expect(parsed.limit).toBe(25);
      expect(parsed.role).toBe('fan');
      expect(parsed.status).toBe('suspended');
    });

    it('parses chat_hidden realtime WebSocket event cleanly', () => {
      const event = parseRealtimeMatchEvent({
        type: 'chat_hidden',
        matchId: 'demo',
        messageId: crypto.randomUUID(),
        hiddenAt: new Date().toISOString(),
        timestamp: new Date().toISOString(),
      });
      expect(event?.type).toBe('chat_hidden');
    });
  });

  describe('RBAC Enforcement & Suspended Account Rejection', () => {
    const tokens = new TokenService({
      secret: TEST_JWT_SECRET,
      expiresIn: '1h',
      issuer: 'krikbuzz-live',
      audience: 'krikbuzz-web',
    });

    const fanId: string = crypto.randomUUID();
    const adminId: string = crypto.randomUUID();
    const suspendedId: string = crypto.randomUUID();

    function createTestAdminApp() {
      const users = new Map<
        string,
        {
          id: string;
          name: string;
          email: string;
          role: 'fan' | 'admin';
          isActive: boolean;
          createdAt: string;
        }
      >([
        [
          fanId,
          {
            id: fanId,
            name: 'Fan User',
            email: 'fan@example.com',
            role: 'fan',
            isActive: true,
            createdAt: new Date().toISOString(),
          },
        ],
        [
          adminId,
          {
            id: adminId,
            name: 'Admin User',
            email: 'admin@example.com',
            role: 'admin',
            isActive: true,
            createdAt: new Date().toISOString(),
          },
        ],
        [
          suspendedId,
          {
            id: suspendedId,
            name: 'Suspended Fan',
            email: 'suspended@example.com',
            role: 'fan',
            isActive: false,
            createdAt: new Date().toISOString(),
          },
        ],
      ]);

      const mockAuth = createAuthenticateMiddleware({
        tokens,
        revocation: {
          isTokenRevoked: async () => false,
          revokeToken: async () => {},
        } as never,
        repository: {
          findUserById: async (id: string) => users.get(id) ?? null,
        } as never,
      });

      const mockAdminService = new AdminService();
      vi.spyOn(mockAdminService, 'getMatches').mockResolvedValue({
        matches: [],
        simulatorHealth: {
          status: 'HEALTHY',
          lastBallAt: null,
          lagSeconds: 1,
          heartbeatAt: null,
          note: 'OK',
        },
        generatedAt: new Date().toISOString(),
      });
      vi.spyOn(mockAdminService, 'getAuditLogs').mockResolvedValue({
        logs: [],
        pagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
      });

      const adminRouter = createAdminRealtimeRouter({
        service: mockAdminService,
        authenticateMiddleware: mockAuth,
        authorizeAdminMiddleware: authorize('admin'),
      });

      return createApp({ adminRealtimeRouter: adminRouter });
    }

    it('rejects unauthenticated requests with 401', async () => {
      const app = createTestAdminApp();
      const res = await request(app).get('/api/admin/matches');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    });

    it('rejects fan tokens across all admin endpoints with 403 FORBIDDEN', async () => {
      const app = createTestAdminApp();
      const { token } = tokens.generateAccessToken({ userId: fanId, role: 'fan' });

      const r1 = await request(app)
        .get('/api/admin/matches')
        .set('Authorization', `Bearer ${token}`);
      expect(r1.status).toBe(403);
      expect(r1.body.error.code).toBe('FORBIDDEN');

      const r2 = await request(app)
        .patch(`/api/admin/users/${fanId}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isActive: false, reason: 'Attempt escalation' });
      expect(r2.status).toBe(403);

      const r3 = await request(app)
        .patch(`/api/admin/chat/messages/${crypto.randomUUID()}/hide`)
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'Unauthorized hide' });
      expect(r3.status).toBe(403);
    });

    it('rejects existing valid JWT of suspended user immediately with 401 ACCOUNT_DISABLED', async () => {
      const app = createTestAdminApp();
      const { token } = tokens.generateAccessToken({ userId: suspendedId, role: 'fan' });

      const res = await request(app)
        .get('/api/admin/matches')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
    });

    it('allows verified active admin user to access admin endpoints', async () => {
      const app = createTestAdminApp();
      const { token } = tokens.generateAccessToken({ userId: adminId, role: 'admin' });

      const resMatches = await request(app)
        .get('/api/admin/matches')
        .set('Authorization', `Bearer ${token}`);
      expect(resMatches.status).toBe(200);
      expect(resMatches.body.simulatorHealth.status).toBe('HEALTHY');

      const resLogs = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${token}`);
      expect(resLogs.status).toBe(200);
    });
  });

  describe('Multi-Instance Redis Metrics Aggregation', () => {
    it('aggregates active connections & deliveries across backend-a and backend-b', () => {
      const localCollector = new WebSocketMetricsCollector();
      const snapA = new WebSocketMetricsCollector().getSnapshot();
      snapA.totalActiveConnections = 28;
      snapA.activeConnectionsByMatch = { demo: 28 };
      snapA.liveDeliveryCount = 120;
      snapA.maxBroadcastDurationMs = 14;
      snapA.lastCommittedSeqByMatch = { demo: 500 };
      snapA.lastBroadcastSeqByMatch = { demo: 500 };
      snapA.redisConnected = true;

      const snapB = new WebSocketMetricsCollector().getSnapshot();
      snapB.totalActiveConnections = 24;
      snapB.activeConnectionsByMatch = { demo: 24 };
      snapB.liveDeliveryCount = 115;
      snapB.maxBroadcastDurationMs = 22;
      snapB.lastCommittedSeqByMatch = { demo: 501 };
      snapB.lastBroadcastSeqByMatch = { demo: 500 };
      snapB.redisConnected = true;

      const aggregated = aggregateInstanceSnapshots('backend-a', localCollector.getSnapshot(), [
        {
          instanceId: 'backend-b',
          processGenerationId: 'backend-b:1111',
          hostname: 'host-b',
          pid: 202,
          uptimeSeconds: 100,
          redisConnected: true,
          updatedAt: new Date().toISOString(),
          metrics: snapB,
        },
        {
          instanceId: 'backend-a',
          processGenerationId: 'backend-a:0000',
          hostname: 'host-a',
          pid: 101,
          uptimeSeconds: 100,
          redisConnected: true,
          updatedAt: new Date().toISOString(),
          metrics: snapA,
        },
      ]);

      expect(aggregated.aggregationMode).toBe('redis-multi-instance');
      expect(aggregated.activeInstanceCount).toBe(2);
      expect(aggregated.totalActiveConnections).toBe(52);
      expect(aggregated.activeConnectionsByMatch['demo']).toBe(52);
      expect(aggregated.liveDeliveryCount).toBe(235);
      expect(aggregated.maxBroadcastDurationMs).toBe(22);
      expect(aggregated.matches['demo']?.lastCommittedSeq).toBe(501);
    });

    it('falls back gracefully when no remote Redis snapshots exist', () => {
      const collector = new WebSocketMetricsCollector();
      collector.recordCommittedSeq('demo', 42);
      const result = aggregateInstanceSnapshots('backend-a', collector.getSnapshot(), []);
      expect(result.aggregationMode).toBe('single-instance-fallback');
      expect(result.activeInstanceCount).toBe(1);
      expect(result.matches['demo']?.lastCommittedSeq).toBe(42);
    });
  });
});
