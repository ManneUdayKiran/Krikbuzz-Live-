import { Router, type Request, type Response } from 'express';
import { getEnv } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import {
  webSocketMetrics as defaultWebSocketMetrics,
  type WebSocketMetricsCollector,
} from '../../websocket/websocket-metrics.js';
import { chatService } from '../chat/chat.service.js';
import { askMetrics } from '../ask/ask.metrics.js';
import { commentaryService } from '../commentary/commentary.service.js';
import { notificationsService } from '../notifications/notifications.service.js';
import { summaryService } from '../summary/summary.service.js';

export function createAdminRealtimeRouter(
  metrics: WebSocketMetricsCollector = defaultWebSocketMetrics,
): Router {
  const router = Router();

  router.get(
    '/realtime/metrics',
    authenticate,
    authorize('admin'),
    (_req: Request, res: Response) => {
      res.status(200).json({
        instanceId: getEnv().INSTANCE_ID,
        ...metrics.getSnapshot(),
        moderation: chatService.getModerationMetrics(),
      });
    },
  );

  router.get(
    '/ai/commentary/metrics',
    authenticate,
    authorize('admin'),
    async (_req: Request, res: Response, next) => {
      try {
        const snapshot = await commentaryService.getAdminMetrics();
        res.status(200).json(snapshot);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/ai/ask/metrics',
    authenticate,
    authorize('admin'),
    (_req: Request, res: Response) => {
      res.status(200).json(askMetrics.getSnapshot());
    },
  );

  router.get(
    '/ai/summary/metrics',
    authenticate,
    authorize('admin'),
    async (_req: Request, res: Response, next) => {
      try {
        const snapshot = await summaryService.getAdminMetrics();
        res.status(200).json(snapshot);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/push/metrics',
    authenticate,
    authorize('admin'),
    async (_req: Request, res: Response, next) => {
      try {
        const snapshot = await notificationsService.getAdminMetrics();
        res.status(200).json(snapshot);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}

export const adminRealtimeRouter = createAdminRealtimeRouter();
