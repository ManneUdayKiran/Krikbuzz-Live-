import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { type PrismaClient } from '@prisma/client';
import { createPrismaClient } from '../../src/client.js';

function loadRootEnv(startDir: string = process.cwd()): void {
  let current = path.resolve(startDir);
  while (true) {
    const pkgPath = path.join(current, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { workspaces?: unknown };
        if (Array.isArray(parsed.workspaces)) {
          const envPath = path.join(current, '.env');
          if (fs.existsSync(envPath)) {
            dotenv.config({ path: envPath, override: false });
          }
          return;
        }
      } catch {
        // Continue walking up
      }
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return;
    }
    current = parent;
  }
}

export function getSafeTestDatabaseUrl(): string {
  loadRootEnv();

  const testUrl = process.env['TEST_DATABASE_URL'];
  if (!testUrl) {
    throw new Error(
      'TEST_DATABASE_URL is not set. Database integration tests require an isolated PostgreSQL test database.',
    );
  }

  const parsedTest = new URL(testUrl);
  const testDbName = parsedTest.pathname.replace('/', '');

  if (!testDbName.toLowerCase().includes('test')) {
    throw new Error(
      `Refusing to run destructive test resets on "${testDbName}": TEST_DATABASE_URL database name must include "test".`,
    );
  }

  const devUrl = process.env['DATABASE_URL'];
  if (devUrl && devUrl === testUrl) {
    throw new Error(
      'Refusing to run integration tests when TEST_DATABASE_URL equals DATABASE_URL.',
    );
  }

  return testUrl;
}

export function createTestDbClient(): PrismaClient {
  const url = getSafeTestDatabaseUrl();
  return createPrismaClient(url);
}

export async function verifyTestDbReady(client: PrismaClient): Promise<void> {
  await client.$queryRaw`SELECT 1`;
}

export async function resetTestDatabase(client: PrismaClient): Promise<void> {
  await client.$executeRawUnsafe(`
    TRUNCATE TABLE
      outbox_events,
      push_subscriptions,
      innings_summaries,
      chat_messages,
      predictions,
      balls,
      overs,
      innings,
      match_players,
      match_cycles,
      matches,
      players,
      teams,
      users
    RESTART IDENTITY CASCADE;
  `);
}
