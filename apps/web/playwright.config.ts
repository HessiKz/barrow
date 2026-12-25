import { defineConfig, devices } from '@playwright/test';
import { e2eBaseUrl } from './e2e/base-url';

// No webServer on purpose: these tests never build or start anything. Start staging first
// (docs/redesign/STAGING.md).
const baseURL = e2eBaseUrl();
// Some specs read the address themselves; give them the checked one.
if (process.env.SCAN_BASE_URL) e2eBaseUrl(process.env.SCAN_BASE_URL);
process.env.E2E_BASE_URL = baseURL;
process.env.SCAN_BASE_URL = baseURL;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  timeout: 45_000,
  workers: 1,
  use: {
    baseURL,
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
