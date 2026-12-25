import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { DEFAULT_SIMULATION_INTERVAL_MS, DEMO_MATCH_ID } from '@krikbuzz/shared';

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

const simulatorEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required for simulator'),
  DEMO_MATCH_ID: z.string().min(1).default(DEMO_MATCH_ID),
  SIMULATION_ENABLED: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? true : v.toLowerCase() !== 'false')),
  SIMULATION_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(3000, 'SIMULATION_INTERVAL_MS must not exceed 3000ms for demo cadence')
    .default(DEFAULT_SIMULATION_INTERVAL_MS),
  SIMULATION_RETRY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SIMULATION_LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .optional(),
});

export type SimulatorEnv = z.infer<typeof simulatorEnvSchema>;

export function getSimulatorEnv(): SimulatorEnv {
  loadRootEnv();
  return simulatorEnvSchema.parse(process.env);
}
