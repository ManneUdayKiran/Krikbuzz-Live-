import { Prisma, PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

/**
 * Injects a bounded `connection_limit` query parameter into PostgreSQL connection URLs
 * when `DATABASE_POOL_LIMIT` is specified and the URL does not already override it.
 * Prevents scaled multi-process topologies (backends, simulator, workers) from exhausting
 * PostgreSQL's `max_connections`.
 */
export function resolveBoundedDatabaseUrl(
  rawUrl: string | undefined = process.env['DATABASE_URL'],
  poolLimitRaw: string | undefined = process.env['DATABASE_POOL_LIMIT'],
): string | undefined {
  if (!rawUrl || rawUrl.trim() === '') {
    return undefined;
  }
  const trimmed = rawUrl.trim();
  const parsedLimit = Number(poolLimitRaw);
  if (!poolLimitRaw || !Number.isInteger(parsedLimit) || parsedLimit < 1) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', String(parsedLimit));
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  const effectiveUrl = resolveBoundedDatabaseUrl(databaseUrl);
  return new PrismaClient({
    ...(effectiveUrl ? { datasources: { db: { url: effectiveUrl } } } : {}),
    log: process.env['NODE_ENV'] === 'development' ? ['warn', 'error'] : ['error'],
  });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env['NODE_ENV'] !== 'production') {
  globalForPrisma.prisma = prisma;
}

export async function checkDatabaseHealth(client: PrismaClient = prisma): Promise<boolean> {
  if (!process.env['DATABASE_URL']) {
    return false;
  }

  try {
    await client.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function disconnectDatabase(client: PrismaClient = prisma): Promise<void> {
  await client.$disconnect();
}

export { Prisma, PrismaClient };
