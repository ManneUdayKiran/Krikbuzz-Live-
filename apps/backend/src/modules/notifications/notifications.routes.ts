import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import { createPushTestRateLimitMiddleware } from '../../middleware/push-rate-limit.js';
import {
  notificationsController as defaultController,
  type NotificationsController,
} from './notifications.controller.js';

export function createNotificationsRouter(options?: {
  controller?: NotificationsController;
  authenticate?: RequestHandler;
  testRateLimiter?: RequestHandler;
}): Router {
  const router = Router();
  const controller = options?.controller ?? defaultController;
  const auth = options?.authenticate ?? defaultAuthenticate;
  const testLimiter = options?.testRateLimiter ?? createPushTestRateLimitMiddleware();

  router.get('/public-key', controller.getPublicKey);
  router.post('/subscribe', auth, controller.subscribe);
  router.get('/status', auth, controller.getStatus);
  router.delete('/subscriptions/:id', auth, controller.unsubscribe);
  router.post('/test', auth, testLimiter, controller.sendTest);

  return router;
}

export const notificationsRouter = createNotificationsRouter();
