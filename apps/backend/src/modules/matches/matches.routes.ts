import { Router, type NextFunction, type Request, type Response } from 'express';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import {
  matchController as defaultMatchController,
  type MatchController,
} from './match.controller.js';

type AsyncMiddleware = (req: Request, res: Response, next: NextFunction) => void | Promise<void>;

export interface MatchesRouterDeps {
  authenticateMiddleware?: AsyncMiddleware;
  controller?: MatchController;
  onSimulateAuthorized?: (req: Request, res: Response, next: NextFunction) => void;
}

export function createMatchesRouter(deps: MatchesRouterDeps = {}): Router {
  const router = Router();
  const authMiddleware = deps.authenticateMiddleware ?? defaultAuthenticate;
  const controller = deps.controller ?? defaultMatchController;

  router.get('/', controller.listMatches);
  router.get('/:id', controller.getMatchSnapshot);
  router.get('/:id/balls', controller.getBallsSince);
  router.get('/:id/history', controller.getCommentaryHistory);
  router.get('/:id/scorecard', controller.getScorecard);
  router.get('/:id/overs', controller.getOvers);
  router.get('/:id/innings', controller.getInnings);
  router.get('/:id/analytics', controller.getAnalytics);
  router.get('/:id/info', controller.getMatchInfo);

  const simulateHandler = deps.onSimulateAuthorized ?? controller.simulateDelivery;
  router.post('/:id/simulate', authMiddleware, authorize('admin'), simulateHandler);

  return router;
}

export const matchesRouter = createMatchesRouter();
