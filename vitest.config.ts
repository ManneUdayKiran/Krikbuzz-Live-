import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'backend-and-shared',
          environment: 'node',
          include: [
            'tests/contract/**/*.test.ts',
            'tests/websocket/**/*.test.ts',
            'tests/commentary/**/*.test.ts',
            'tests/ask/**/*.test.ts',
            'tests/summary/**/*.test.ts',
            'tests/scale/**/*.test.ts',
            'tests/push/**/*.test.ts',
            'apps/backend/src/**/*.test.ts',
            'apps/worker/src/**/*.test.ts',
            'packages/ai/src/**/*.test.ts',
            'packages/shared/src/**/*.test.ts',
            'packages/database/src/**/*.test.ts',
            'packages/cricket-engine/src/**/*.test.ts',
          ],
          exclude: ['**/*.integration.test.ts', '**/node_modules/**', '**/dist/**'],
          env: {
            NODE_ENV: 'test',
            LOG_LEVEL: 'silent',
            JWT_SECRET: 'test-only-jwt-secret-at-least-32-bytes-long-0001',
          },
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'frontend',
          environment: 'jsdom',
          setupFiles: ['apps/frontend/src/test/setup.ts'],
          include: ['apps/frontend/src/**/*.test.tsx'],
          testTimeout: 15_000,
        },
      },
      {
        test: {
          name: 'database-integration',
          environment: 'node',
          include: [
            'packages/database/tests/**/*.integration.test.ts',
            'apps/backend/src/**/*.integration.test.ts',
            'tests/contract/**/*.integration.test.ts',
          ],
          testTimeout: 30_000,
          hookTimeout: 30_000,
          fileParallelism: false,
        },
      },
    ],
  },
});
