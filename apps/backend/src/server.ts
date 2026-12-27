import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { disconnectDatabase } from '@krikbuzz/database';
import { app } from './app.js';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { setServerDraining } from './modules/health/health.routes.js';
import { AdminInstanceMetricsPublisher } from './modules/admin/instance-metrics.publisher.js';
import { disconnectRedis } from './services/redis.js';
import { webSocketMetrics } from './websocket/websocket-metrics.js';
import { createWebSocketRuntime } from './websocket/websocket.server.js';

const env = getEnv();
const processGenerationId = `${env.INSTANCE_ID}:${randomUUID().slice(0, 8)}`;
const httpServer = http.createServer(app);
const wsRuntime = createWebSocketRuntime({
  httpServer,
  instanceId: processGenerationId,
  metrics: webSocketMetrics,
  config: { enablePresenceBroadcast: true },
  ...(env.REDIS_URL ? { redisUrl: env.REDIS_URL } : {}),
  logger,
});
const adminInstancePublisher = new AdminInstanceMetricsPublisher({
  processGenerationId,
  metrics: wsRuntime.metrics,
});

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  setServerDraining(true);

  logger.info({ signal }, 'Shutdown signal received, closing WebSocket & HTTP server');

  const forceExitTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    await adminInstancePublisher.stop();
    await wsRuntime.shutdown();

    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });

    await Promise.allSettled([disconnectRedis(), disconnectDatabase()]);
    clearTimeout(forceExitTimer);
    logger.info('Graceful shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'Error during graceful shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

async function startServer(): Promise<void> {
  await wsRuntime.start();
  adminInstancePublisher.start();
  httpServer.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        instanceId: env.INSTANCE_ID,
        processGenerationId,
        nodeEnv: env.NODE_ENV,
        wsPath: env.WS_PATH,
      },
      'Krikbuzz Live backend listening',
    );
  });
}

void startServer().catch((err: unknown) => {
  logger.error({ err }, 'Failed to start Krikbuzz Live backend');
  process.exit(1);
});
