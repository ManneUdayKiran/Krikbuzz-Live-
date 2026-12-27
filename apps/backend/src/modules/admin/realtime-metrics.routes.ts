import { Router, type NextFunction, type Request, type Response } from 'express';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import { authorize as defaultAuthorize } from '../../middleware/authorize.js';
import {
  webSocketMetrics as defaultWebSocketMetrics,
  type WebSocketMetricsCollector,
} from '../../websocket/websocket-metrics.js';
import { AdminController } from './admin.controller.js';
import { adminService as defaultAdminService, type AdminService } from './admin.service.js';

type AsyncMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<void>;

export interface AdminRouterDeps {
  metrics?: WebSocketMetricsCollector;
  service?: AdminService;
  authenticateMiddleware?: AsyncMiddleware;
  authorizeAdminMiddleware?: AsyncMiddleware;
}

export function createAdminRealtimeRouter(
  metricsOrDeps: WebSocketMetricsCollector | AdminRouterDeps = defaultWebSocketMetrics,
): Router {
  const deps: AdminRouterDeps =
    'getSnapshot' in metricsOrDeps ? { metrics: metricsOrDeps } : metricsOrDeps;

  const wsMetrics = deps.metrics ?? defaultWebSocketMetrics;
  const service = deps.service ?? defaultAdminService;
  const authMiddleware = deps.authenticateMiddleware ?? defaultAuthenticate;
  const adminMiddleware = deps.authorizeAdminMiddleware ?? defaultAuthorize('admin');
  const controller = new AdminController(wsMetrics, service);

  const router = Router();
  router.use(authMiddleware, adminMiddleware);

  router.get('/overview', controller.getOverview);
  router.get('/matches', controller.getMatches);

  router.get('/users', controller.getUsers);
  router.get('/users/:id', controller.getUserDetail);
  router.patch('/users/:id/status', controller.updateUserStatus);

  router.get('/chat/messages', controller.getChatMessages);
  router.get('/chat/moderation', controller.getChatModeration);
  router.patch('/chat/messages/:id/hide', controller.hideChatMessage);

  router.get('/predictions/overview', controller.getPredictionsOverview);
  router.get('/predictions', controller.getPredictionsList);
  router.get('/predictions/overs', controller.getOversList);

  router.get('/realtime/metrics', controller.getRealtimeMetrics);

  router.get('/ai/commentary/metrics', controller.getCommentaryMetrics);
  router.get('/ai/ask/metrics', controller.getAskMetrics);
  router.get('/ai/summary/metrics', controller.getSummaryMetrics);
  router.get('/push/metrics', controller.getPushMetrics);

  router.get('/audit-logs', controller.getAuditLogs);

  return router;
}

export const adminRealtimeRouter = createAdminRealtimeRouter();
