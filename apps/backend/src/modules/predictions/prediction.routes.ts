import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import {
  predictionController as defaultController,
  type PredictionController,
} from './prediction.controller.js';

export function createPredictionsRouter(
  controller: PredictionController = defaultController,
): Router {
  const router = Router();

  router.get('/:id/predictions/available', controller.getAvailable);
  router.get('/:id/predictions/me', authenticate, controller.getMine);
  router.get('/:id/predictions/me/stats', authenticate, controller.getMyStats);
  router.post('/:id/predictions', authenticate, authorize('fan', 'admin'), controller.submit);

  return router;
}

export const predictionsRouter = createPredictionsRouter();
