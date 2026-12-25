import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'pwa-offline.spec.ts',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: process.env['PWA_BASE_URL'] ?? 'http://127.0.0.1:4173',
    ...(process.platform === 'win32' ? { channel: 'chrome' } : {}),
    serviceWorkers: 'allow',
    trace: 'retain-on-failure',
  },
  webServer: {
    command:
      'node node_modules/vite/bin/vite.js preview --config apps/frontend/vite.config.ts apps/frontend --host 127.0.0.1 --port 4173 --strictPort',
    cwd: '../..',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
