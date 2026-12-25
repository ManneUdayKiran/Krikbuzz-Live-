import { disconnectDatabase, prisma } from '@krikbuzz/database';
import { getSimulatorEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { SimulationScheduler } from './scheduler/simulation.scheduler.js';
import { recoverSimulationMatches } from './services/match-state.service.js';

let scheduler: SimulationScheduler | null = null;
let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  logger.info({ signal }, 'Simulator shutdown signal received');

  try {
    if (scheduler) {
      await scheduler.stop();
    }
    await disconnectDatabase(prisma);
    logger.info('Simulator shutdown complete');
    process.exit(0);
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : String(error) },
      'Error during simulator shutdown',
    );
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

async function main(): Promise<void> {
  const env = getSimulatorEnv();

  logger.info(
    {
      matchId: env.DEMO_MATCH_ID,
      intervalMs: env.SIMULATION_INTERVAL_MS,
      simulationEnabled: env.SIMULATION_ENABLED,
      maxRetries: env.SIMULATION_RETRY_MAX_ATTEMPTS,
    },
    'Simulator started',
  );

  if (!env.SIMULATION_ENABLED) {
    logger.warn('SIMULATION_ENABLED is false; simulator will remain idle');
    return;
  }

  const activeMatches = await recoverSimulationMatches(env.DEMO_MATCH_ID, prisma);
  const matchIds = activeMatches.length > 0 ? activeMatches.map((m) => m.id) : [env.DEMO_MATCH_ID];

  scheduler = new SimulationScheduler({
    matchIds,
    defaultIntervalMs: env.SIMULATION_INTERVAL_MS,
    maxRetries: env.SIMULATION_RETRY_MAX_ATTEMPTS,
    client: prisma,
  });

  scheduler.start();
}

main().catch((error: unknown) => {
  logger.error(
    { err: error instanceof Error ? error.message : String(error) },
    'Simulator startup failed',
  );
  void disconnectDatabase(prisma).finally(() => process.exit(1));
});
