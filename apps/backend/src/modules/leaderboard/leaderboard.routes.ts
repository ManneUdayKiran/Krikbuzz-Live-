import { Router } from 'express';
import {
  leaderboardController as defaultController,
  type LeaderboardController,
} from './leaderboard.controller.js';

export function createLeaderboardRouter(
  controller: LeaderboardController = defaultController,
): Router {
  const router = Router();
  router.get('/:id/leaderboard', controller.getLeaderboard);
  return router;
}

export const leaderboardRouter = createLeaderboardRouter();
