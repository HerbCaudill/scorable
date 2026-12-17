import { defineConfig } from "@playwright/test"

const PORT = 5175
const SYNC_SERVER_PORT = 3031

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "**/pwa/**",
  timeout: 10000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 1,
  workers: process.env.CI ? 1 : undefined,
  reporter: "line",

  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [
    {
      name: "Mobile Safari",
      use: {
        browserName: "webkit",
        viewport: { width: 485, height: 932 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: `pnpm tsx e2e/sync-server.ts`,
      port: SYNC_SERVER_PORT,
      reuseExistingServer: false,
    },
    {
      command: `pnpm dev:app --port ${PORT}`,
      env: { VITE_SYNC_SERVER_URL: `ws://localhost:${SYNC_SERVER_PORT}` },
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
    },
  ],
})
