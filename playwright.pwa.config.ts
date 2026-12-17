import { defineConfig, devices } from "@playwright/test"
import { createHash } from "node:crypto"

// Each checkout previews on its own port, so other apps and worktrees never answer in its place.
const port =
  Number(process.env.PW_PWA_PORT) ||
  20_000 + (createHash("sha1").update(process.cwd()).digest().readUInt16BE(0) % 10_000)
const baseURL = `http://127.0.0.1:${port}`

/** Exercise real service-worker updates on an isolated production origin. */
export default defineConfig({
  testDir: "./e2e/pwa",
  // Each test caches the whole app offline, including the 31 MB word list, more than once.
  timeout: 120_000,
  workers: 1,
  use: { baseURL, trace: "on-first-retry" },
  // Scorable is played on phones, so check the notice in a phone viewport.
  projects: [{ name: "production-mobile-chromium", use: { ...devices["Pixel 7"] } }],
  webServer: {
    command: `pnpm build && pnpm preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    // The production build bundles the word list and can take minutes on slower machines.
    timeout: 300_000,
  },
})
