import { Router } from 'express';
import {
  summaryController as defaultController,
  type SummaryController,
} from './summary.controller.js';

export function createSummaryRouter(controller: SummaryController = defaultController): Router {
  const router = Router();

  router.get('/:id/summary', controller.getSummary);
  router.get('/:id/summaries', controller.listSummaries);

  return router;
}

export const summaryRouter = createSummaryRouter();
