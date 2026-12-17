import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:8792',
    headless: true,
    channel: 'chrome',
  },
  webServer: {
    command: 'npx wrangler pages dev . --port 8792 --ip 127.0.0.1',
    url: 'http://127.0.0.1:8792/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 45_000,
  },
});
