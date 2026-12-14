import { defineConfig } from '@playwright/test';

const useLocalEdge = !process.env.CI && process.platform === 'win32';

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  reporter: 'list',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173',
    headless: true,
    ...(useLocalEdge ? { channel: 'msedge' } : {}),
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173',
    cwd: './client',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
