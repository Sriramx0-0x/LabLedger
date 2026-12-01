/**
 * Visual regression suite. Every screen is compared to its last approved
 * screenshot in tests/visual.spec.ts-snapshots/. Run before every checkpoint commit:
 *   pnpm test:visual          → fails if any screen changed
 *   pnpm test:visual:update   → accept the new look as the baseline
 */
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts", // unit tests (tests/unit/*.test.ts) run with vitest
  globalSetup: "./tests/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  expect: {
    timeout: 10_000, // the dev server compiles and the suite shares one machine: give UI updates room
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled", caret: "hide" },
  },
  use: {
    baseURL: "https://localhost:3000",
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // pins the calendar's "today" so screenshots are stable (see clockNow in src/lib/calendar.ts)
    command: "LABLEDGER_TODAY=2026-11-30 pnpm dev:lan",
    url: "https://localhost:3000",
    ignoreHTTPSErrors: true,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
