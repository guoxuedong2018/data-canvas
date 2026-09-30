import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Playwright loads this config as CommonJS, so it cannot import serve.mjs, and a JSON
// import would land behind an interop wrapper. Reading the file keeps both sides on
// the same ports without a second copy of the numbers.
const gates = JSON.parse(readFileSync(resolve(__dirname, 'scripts/gates/gates.config.json'), 'utf8'));
const APP_PORT = Number(process.env.GATES_APP_PORT || gates.appPort);
const BASE_URL = `http://127.0.0.1:${APP_PORT}`;

// End-to-end, visual and performance projects (DC_P2_01_QUALITY_GATES) and the API
// contract project (DC_P2_02_DATA_LAYER).
// Retries stay at zero on purpose: a retry hides a flaky test instead of fixing it,
// and F1 is judged by five consecutive clean runs.
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  },
  projects: [
    {
      // API contract (DC_P2_02): the request client against the real services, no browser.
      name: 'api',
      testDir: 'tests/api',
      testMatch: /.*\.api\.ts$/,
      // Each file builds one project in beforeAll; files run in parallel, tests in order.
      fullyParallel: false,
    },
    {
      name: 'smoke',
      testDir: 'tests/e2e',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'visual',
      testDir: 'tests/visual',
      testMatch: /.*\.visual\.ts$/,
      // One baseline set per OS: font rendering differs between macOS and Linux.
      snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{arg}{ext}',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002 } },
    },
  ],
  webServer: {
    command: 'node scripts/gates/serve.mjs up',
    url: BASE_URL,
    // npm run gates starts the services once for all browser gates (visual, perf,
    // smoke), locally and in CI, so an already running server is always reused.
    reuseExistingServer: true,
    timeout: 300_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
