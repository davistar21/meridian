import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);

/**
 * End-to-end tests run against a production build by default, because only
 * production enforces the strict Content-Security-Policy (development allows
 * inline styles and eval). Set E2E_DEV=1 for a quicker run against `next dev`.
 */
const dev = process.env.E2E_DEV === "1";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "list" : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: dev
      ? `pnpm next dev --port ${PORT}`
      : `pnpm next build && pnpm next start --port ${PORT}`,
    url: `http://localhost:${PORT}/dev/ui`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: {
      // The preview page and mocks are for this test build only. Auth is mocked too, so the
      // suite runs without Postgres; set E2E_API_MOCKS=noah to test real sign-in against a seeded DB.
      ENABLE_UI_PREVIEW: "true",
      NEXT_PUBLIC_API_MOCKS: process.env.E2E_API_MOCKS ?? "all",
      ALLOW_MOCKS_IN_PRODUCTION: "true",
      // .env.local turns dev login on, which a production server refuses to
      // start with. Tests never use it, so the build always runs without it.
      AUTH_DEV_LOGIN: "false",
    },
  },
});
