import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'url'
import { resolve } from 'path'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

/**
 * Default: local Playwright against the local Vite + API stack (fastest).
 * Optional extra: set E2E_LIVE_DEMO=1 (and optionally E2E_LIVE_DEMO_URL) to also
 * run `live-demo.spec.ts` against the public demo. CI must not set these unless
 * intentionally opting into a production smoke.
 */
const liveDemoEnabled = process.env.E2E_LIVE_DEMO === '1'
const liveDemoOnly = process.env.E2E_LIVE_DEMO_ONLY === '1'
const liveDemoUrl = (
  process.env.E2E_LIVE_DEMO_URL || 'https://flex-calendar-ecru.vercel.app'
).replace(/\/$/, '')

const localProject = {
  name: 'chromium-local',
  testIgnore: [/live-demo\.spec\.ts$/],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:5174',
  },
}

const liveDemoProject = {
  name: 'chromium-live-demo',
  testMatch: [/live-demo\.spec\.ts$/],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: liveDemoUrl,
  },
}

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false, // Run smoke tests sequentially to avoid DB conflicts
  retries: 0,
  // Live-only runs skip the local Mongo/API harness.
  globalSetup: liveDemoOnly
    ? undefined
    : resolve(__dirname, 'tests/e2e/global-setup.ts'),
  globalTeardown: liveDemoOnly
    ? undefined
    : resolve(__dirname, 'tests/e2e/global-teardown.ts'),
  use: {
    trace: 'on-first-retry',
    video: 'off',
  },
  webServer: liveDemoOnly
    ? undefined
    : [
        {
          command: 'bunx vite --port 5174 --strictPort',
          url: 'http://localhost:5174',
          reuseExistingServer: !process.env.CI,
          stdout: 'ignore',
          stderr: 'pipe',
          env: {
            VITE_API_URL: 'http://localhost:3334/api',
          },
        },
      ],
  projects: liveDemoOnly
    ? [liveDemoProject]
    : liveDemoEnabled
      ? [localProject, liveDemoProject]
      : [localProject],
})
