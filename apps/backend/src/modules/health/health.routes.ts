import { Router, type Request, type Response } from 'express';
import { checkDatabaseHealth } from '@krikbuzz/database';
import type { HealthResponse, ReadinessResponse } from '@krikbuzz/shared';
import { checkRedisHealth } from '../../services/redis.js';

let isServerDraining = false;

export function setServerDraining(draining: boolean): void {
  isServerDraining = draining;
}

export function getServerDraining(): boolean {
  return isServerDraining;
}

export const healthRouter = Router();

healthRouter.get('/health', (_req: Request, res: Response) => {
  const body: HealthResponse = { status: 'ok' };
  res.status(200).json(body);
});

healthRouter.get('/ready', async (_req: Request, res: Response) => {
  if (isServerDraining) {
    const body: ReadinessResponse = {
      status: 'not_ready',
      services: {
        postgres: 'down',
        redis: 'down',
      },
    };
    res.status(503).json(body);
    return;
  }

  const [postgresUp, redisUp] = await Promise.all([checkDatabaseHealth(), checkRedisHealth()]);
  const isReady = postgresUp && redisUp;

  const body: ReadinessResponse = {
    status: isReady ? 'ready' : 'not_ready',
    services: {
      postgres: postgresUp ? 'up' : 'down',
      redis: redisUp ? 'up' : 'down',
    },
  };

  res.status(isReady ? 200 : 503).json(body);
});
