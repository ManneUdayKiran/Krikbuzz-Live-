import { Router, type RequestHandler } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { chatController as defaultController, type ChatController } from './chat.controller.js';

export function createChatRouter(
  controller: ChatController = defaultController,
  authenticateMiddleware: RequestHandler = authenticate,
): Router {
  const router = Router();

  router.get('/:id/chat', controller.getHistory);
  router.post(
    '/:id/chat',
    authenticateMiddleware,
    authorize('fan', 'admin'),
    controller.postMessage,
  );

  return router;
}

export const chatRouter = createChatRouter();
