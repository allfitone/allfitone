import { defineConfig, devices } from '@playwright/test'

/**
 * Takes the workspace captures the public landing shows. Not a test: the main
 * config never matches `*.capture.ts`, so the suite never runs it.
 *
 * Run it from `apps/studio-web` when a captured screen changes:
 *
 *   npx playwright test --config=e2e/landing-captures.config.ts
 *
 * It writes into `public/images/landing/`. Next caches optimized images for
 * hours, so a capture that changes gets a new file name, not an overwrite.
 */

const PORT = 3101
const BASE_URL = `http://127.0.0.1:${String(PORT)}`

export default defineConfig({
  testDir: '.',
  testMatch: 'landing-captures.capture.ts',
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: BASE_URL,
    // Captures are drawn at twice the pixels, so they stay sharp on dense screens.
    deviceScaleFactor: 2,
  },
  webServer: {
    command: 'bun run start:e2e',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 300_000,
    env: {
      ...process.env,
      NEXT_PUBLIC_API_URL: 'http://127.0.0.1:8080',
      NEXT_PUBLIC_STAFF_INVITATIONS_ENABLED: 'true',
      NEXT_PUBLIC_POSTHOG_KEY: 'phc_non_production_e2e',
      NEXT_PUBLIC_POSTHOG_HOST: 'https://us.i.posthog.com',
      NEXT_PUBLIC_ANALYTICS_ENVIRONMENT: 'development',
      NEXT_PUBLIC_APP_RELEASE: 'e2e',
      NEXT_DIST_DIR: '.next-e2e',
    },
  },
})
