import { defineConfig, devices } from "@playwright/test";

// End to end tests in a real browser.
// Default: starts the built app on port 3200 with a fresh embedded database.
// E2E_BASE_URL=http://localhost:3000 runs the same tests against any running copy (for example docker compose).
const base = process.env.E2E_BASE_URL ?? "http://localhost:3200";
const channel = process.env.CI ? undefined : "chrome"; // the installed Chrome locally, Playwright's Chromium in CI

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL: base, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel }, grepInvert: /@phone/ },
    { name: "phone", use: { ...devices["Pixel 7"], channel }, grep: /@phone/ },
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: "npx next start -p 3200",
    url: `${base}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { SESSION_SECRET: "e2e-secret-0123456789-abcdefghijklmnopqrstuvwxyz", DATABASE_URL: "", PGDATA: "" },
  },
});
