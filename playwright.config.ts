import { defineConfig, devices } from '@playwright/test'

const port = process.env.ARZI_WEB_PORT ?? '5173'
const baseURL = `http://127.0.0.1:${port}`

/** The inherited environment with undefined entries dropped, so `env` is a plain string map. */
const inheritedEnv = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined),
) as Record<string, string>

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command:
      'npm run dev -w @arzi/web -- --host 127.0.0.1 --port ${ARZI_WEB_PORT:-5173} --strictPort',
    url: baseURL,
    env: {
      ...inheritedEnv,
      VITE_RELAY_URL: 'http://127.0.0.1:8787',
      VITE_GOOGLE_CLIENT_ID: 'test-client.apps.example',
      VITE_ADMIN_GOOGLE_CLIENT_ID: 'test-admin-client.apps.example',
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
