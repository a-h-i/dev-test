import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir:       "./tests/e2e",
  fullyParallel: false,
  workers:       1,
  forbidOnly:    !!process.env.CI,
  retries:       process.env.CI ? 1 : 0,
  reporter:      process.env.CI ? "github" : "list",
  globalSetup:   "./tests/e2e/global-setup",

  use: {
    baseURL:    process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    trace:      "retain-on-failure",
    screenshot: "only-on-failure",
    video:      "retain-on-failure",
  },

  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],

  webServer: process.env.CI
    ? undefined
    : {
        command:             "pnpm dev",
        url:                 "http://localhost:3000",
        reuseExistingServer: true,
        timeout:             120_000,
      },
});
