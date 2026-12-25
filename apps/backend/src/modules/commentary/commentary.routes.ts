import { Router } from 'express';
import {
  commentaryController as defaultController,
  type CommentaryController,
} from './commentary.controller.js';

export function createCommentaryRouter(
  controller: CommentaryController = defaultController,
): Router {
  const router = Router();
  router.get('/:id/commentary', controller.getRange);
  return router;
}

export const commentaryRouter = createCommentaryRouter();
