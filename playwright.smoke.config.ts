import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * Quick checks of a site that is already running: a copy of the version about to go live, then the live site
 * (docs/releases.md). They only read, because they also run on live. The full suite is playwright.config.ts.
 *
 *   SMOKE_URL=https://creator.wonderapps.biz npx playwright test -c playwright.smoke.config.ts
 */
if (!process.env.SMOKE_URL) throw new Error("SMOKE_URL is not set.");
const DEFAULT_CHROMIUM = "/opt/pw-browsers/chromium";
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH ?? (existsSync(DEFAULT_CHROMIUM) ? DEFAULT_CHROMIUM : "");

export default defineConfig({
  testDir: "smoke",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  globalTimeout: 5 * 60_000,
  outputDir: "test-results/smoke",
  reporter: [["list"], ["json", { outputFile: process.env.SMOKE_REPORT || "test-results/smoke.json" }]],
  use: {
    baseURL: process.env.SMOKE_URL,
    launchOptions: chromiumPath ? { executablePath: chromiumPath } : {},
    // GitHub's machines come with Chrome (SMOKE_CHANNEL=chrome).
    ...(process.env.SMOKE_CHANNEL && { channel: process.env.SMOKE_CHANNEL }),
  },
  projects: [
    // Each page is opened once, on a phone: every check uses some of the hosting allowance.
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testMatch: /service\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /pages\.spec\.ts/ },
  ],
});
