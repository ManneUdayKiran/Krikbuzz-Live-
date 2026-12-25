import { findCurrentMatchState, prisma, type PrismaClient } from '@krikbuzz/database';
import { logger } from '../config/logger.js';

export interface ActiveMatchDescriptor {
  id: string;
  title: string;
  simulationIntervalMs: number;
  nextDeliveryAt: Date | null;
}

export async function recoverSimulationMatches(
  defaultMatchId: string,
  client: PrismaClient = prisma,
): Promise<ActiveMatchDescriptor[]> {
  await client.$queryRaw`SELECT 1`;

  const enabledMatches = await client.match.findMany({
    where: { simulationEnabled: true },
    select: {
      id: true,
      title: true,
      simulationIntervalMs: true,
      nextDeliveryAt: true,
    },
  });

  if (enabledMatches.length === 0) {
    logger.warn(
      { defaultMatchId },
      'No simulation-enabled matches found; verify database seed (npm run db:seed)',
    );
    return [];
  }

  for (const match of enabledMatches) {
    const state = await findCurrentMatchState(match.id, client);
    logger.info(
      {
        matchId: match.id,
        cycleNumber: state?.currentCycle?.cycleNumber ?? null,
        inningsNumber: state?.currentInnings?.inningsNumber ?? null,
        overNumber: state?.currentOver?.overNumber ?? null,
        seq: state?.match.currentSeq.toString() ?? '0',
        freeHitPending: state?.currentInnings?.freeHitPending ?? false,
      },
      'Match state recovered',
    );
  }

  return enabledMatches;
}
