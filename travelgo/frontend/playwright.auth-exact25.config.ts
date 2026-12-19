import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const frontendDir = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  testDir: './e2e',
  testMatch: ['auth-admin-exact25.spec.ts', 'admin-team-exact25.spec.ts'],
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:18550', headless: true, trace: 'off', screenshot: 'off', video: 'off' },
  projects: [
    { name: 'edge-desktop-exact25', use: { ...devices['Desktop Chrome'], channel: 'msedge' } },
    { name: 'edge-mobile-exact25', use: { ...devices['iPhone 13'], browserName: 'chromium', channel: 'msedge' } },
  ],
  webServer: {
    command: 'npm.cmd run dev -- --host 127.0.0.1 --port 18550 --strictPort',
    cwd: frontendDir,
    env: { VITE_PROXY_TARGET: 'http://127.0.0.1:18549' },
    url: 'http://127.0.0.1:18550',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
