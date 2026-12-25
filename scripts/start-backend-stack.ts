import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import dotenv from 'dotenv';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const SCHEMA_PATH = 'packages/database/prisma/schema.prisma';

if (fs.existsSync(ENV_PATH)) {
  dotenv.config({ path: ENV_PATH, override: false });
}

function cmd(binary: 'npm' | 'npx' | 'docker'): string {
  if (process.platform === 'win32' && (binary === 'npm' || binary === 'npx')) {
    return `${binary}.cmd`;
  }
  return binary;
}

function runSyncOrFail(command: string, args: string[], label: string): void {
  console.log(`\n[krikbuzz] ${label}...`);
  const res = spawnSync(command, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32' && command.endsWith('.cmd'),
  });
  if (res.error) {
    throw res.error;
  }
  if (res.status !== 0) {
    throw new Error(`${label} exited with code ${res.status ?? 1}`);
  }
}

function isPortOpen(host: string, port: number, timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(ok);
      }
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

async function waitForPort(
  host: string,
  port: number,
  label: string,
  maxWaitMs = 45_000,
): Promise<void> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(host, port)) {
      return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(
    `${label} (${host}:${port}) did not become reachable within ${maxWaitMs / 1000}s`,
  );
}

function resolvePortHost(
  urlValue: string | undefined,
  defaultHost: string,
  defaultPort: number,
): { host: string; port: number } {
  if (!urlValue) {
    return { host: defaultHost, port: defaultPort };
  }
  try {
    const u = new URL(urlValue);
    return {
      host: u.hostname || defaultHost,
      port: u.port ? Number(u.port) : defaultPort,
    };
  } catch {
    return { host: defaultHost, port: defaultPort };
  }
}

async function main(): Promise<void> {
  const degradedMode = process.argv.includes('--allow-degraded');
  const jwtSecret = process.env['JWT_SECRET']?.trim() ?? '';

  if (jwtSecret.length > 0 && Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    console.error('\n[krikbuzz] ERROR: JWT_SECRET in .env must be at least 32 bytes.');
    console.error(
      "Generate a valid secret with:\n  node -e \"console.log(require('node:crypto').randomBytes(32).toString('hex'))\"\n",
    );
    process.exit(1);
  }

  const pgTarget = resolvePortHost(process.env['DATABASE_URL'], '127.0.0.1', 5432);
  const redisTarget = resolvePortHost(process.env['REDIS_URL'], '127.0.0.1', 6379);

  const pgUp = await isPortOpen(pgTarget.host, pgTarget.port);
  const redisUp = await isPortOpen(redisTarget.host, redisTarget.port);

  if (!pgUp || !redisUp) {
    console.log(
      '\n[krikbuzz] PostgreSQL or Redis not reachable; starting infrastructure via docker compose up -d...',
    );
    const dockerRes = spawnSync(cmd('docker'), ['compose', 'up', '-d'], {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      env: process.env,
    });

    if (dockerRes.status !== 0) {
      if (!degradedMode) {
        console.error('\n[krikbuzz] Could not start Docker containers automatically.');
        console.error('Make sure Docker Desktop is running, then re-run: npm run backend');
        process.exit(1);
      }
      console.warn(
        '\n[krikbuzz] Continuing in --allow-degraded API health-only mode (DB/Redis offline).',
      );
    } else {
      console.log('[krikbuzz] Waiting for PostgreSQL and Redis ports to accept connections...');
      await Promise.all([
        waitForPort(pgTarget.host, pgTarget.port, 'PostgreSQL'),
        waitForPort(redisTarget.host, redisTarget.port, 'Redis'),
      ]);
    }
  } else {
    console.log('[krikbuzz] PostgreSQL and Redis already running.');
  }

  // Generate Prisma client & build shared workspace packages first
  runSyncOrFail(
    cmd('npx'),
    ['prisma', 'generate', `--schema=${SCHEMA_PATH}`],
    'Generating Prisma client',
  );
  runSyncOrFail(cmd('npm'), ['run', 'build:packages'], 'Building shared workspace packages');

  const dbNowUp = await isPortOpen(pgTarget.host, pgTarget.port);
  if (dbNowUp) {
    runSyncOrFail(
      cmd('npx'),
      ['prisma', 'migrate', 'deploy', `--schema=${SCHEMA_PATH}`],
      'Applying database migrations',
    );
    runSyncOrFail(
      cmd('npx'),
      ['tsx', 'packages/database/prisma/seed.ts'],
      'Seeding cricket database (idempotent)',
    );
  }

  console.log('\n[krikbuzz] Starting backend (:5000), simulator, and worker together...\n');
  const processesToRun = dbNowUp
    ? [
        '"tsx watch apps/backend/src/server.ts"',
        '"tsx watch apps/simulator/src/index.ts"',
        '"tsx watch apps/worker/src/index.ts"',
      ]
    : ['"tsx watch apps/backend/src/server.ts"'];

  const names = dbNowUp ? 'backend,simulator,worker' : 'backend';
  const colors = dbNowUp ? 'green,yellow,magenta' : 'green';

  const child = spawn(
    cmd('npx'),
    ['concurrently', '--kill-others-on-fail', '-n', names, '-c', colors, ...processesToRun],
    {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      env: process.env,
      shell: process.platform === 'win32',
    },
  );

  const forwardSignal = (sig: NodeJS.Signals) => {
    if (!child.killed) {
      child.kill(sig);
    }
  };
  process.on('SIGINT', () => forwardSignal('SIGINT'));
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

void main().catch((err: unknown) => {
  console.error('\n[krikbuzz] Startup failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
