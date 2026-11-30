import { defineConfig, devices } from '@playwright/test';
import { E2E_AUTH_SECRET, E2E_BASE_URL, E2E_DATABASE_PATH, E2E_PORT } from './e2e/settings';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  // Tests share one seeded SQLite database and change it, so they run one after another
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: E2E_BASE_URL,
    locale: 'uk-UA',
    timezoneId: 'Europe/Kyiv',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'Microsoft Edge',
      use: { ...devices['Desktop Edge'], channel: 'msedge' },
    },
  ],
  webServer: {
    // A fresh database with the project's test data for every run, so the tests do not depend on each other's leftovers
    command: `bun e2e/prepare-database.ts && bun run dev --port ${E2E_PORT}`,
    url: `${E2E_BASE_URL}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      DATABASE_PATH: E2E_DATABASE_PATH,
      AUTH_SECRET: E2E_AUTH_SECRET,
      AUTH_TRUST_HOST: 'true',
      AUTH_URL: E2E_BASE_URL,
      AUTH_GOOGLE_ID: 'e2e-google-client-id',
      AUTH_GOOGLE_SECRET: 'e2e-google-client-secret',
      ADMIN_EMAILS: '',
    },
  },
});
