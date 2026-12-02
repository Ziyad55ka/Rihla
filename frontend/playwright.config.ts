import { defineConfig, devices } from '@playwright/test'

/**
 * Part B: end-to-end tests against the hosted Supabase project, run locally only
 * (never in CI). They start their own backend (port 8002, demo proposals, no
 * emails, no photo look-ups) and frontend (port 5199), so the app you use on
 * 5173/8001 is untouched. Test data rules: docs/e2e.md.
 */
const BACKEND = 'http://localhost:8002'
const FRONTEND = 'http://localhost:5199'

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // Shared accounts and trips: one test at a time, in file order.
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'e2e-report' }]],
  outputDir: 'e2e-results',
  use: { baseURL: FRONTEND, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'phone-ar', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, locale: 'ar' } },
    { name: 'desktop-en', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 }, locale: 'en' } },
  ],
  webServer: [
    {
      command: '.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8002',
      cwd: '../backend',
      url: `${BACKEND}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PROPOSALS_DEMO_MODE: 'true',
        PROPOSALS_DEMO_FILE: 'tests/fixtures/e2e_demo_proposals.json',
        TRIP_EMAILS_ENABLED: 'false',
        PLACE_IMAGES_ENABLED: 'false',
        REGENERATIONS_PER_DAY: '50',
        CORS_ORIGINS: `["${FRONTEND}"]`,
        LOGIN_LIMIT_DB: '.local/e2e-login-limits.sqlite3',
      },
    },
    {
      command: 'npx vite --port 5199 --strictPort',
      url: FRONTEND,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_API_BASE_URL: BACKEND },
    },
  ],
})
