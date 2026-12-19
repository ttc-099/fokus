import { defineConfig } from "@playwright/test";

// every test runs against an isolated copy of the app (e2e/instance.mjs), never the live instance.
// run from the repo root: npx playwright test
// the generation projects call the real model and are opt in: GENERATION=1 npx playwright test
const port = Number(process.env.FOKUS_TEST_PORT || 8799);
const withGeneration = process.env.GENERATION === "1";

export default defineConfig({
  testDir: "./e2e/tests",
  timeout: withGeneration ? 180_000 : 30_000,
  fullyParallel: false,
  workers: 1,
  retries: withGeneration ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "api", testMatch: /api\.(?!generation)/ },
    { name: "desktop", testMatch: /ui\.(?!generation)/, use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile", testMatch: /mobile\./, use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    ...(withGeneration
      ? [
          { name: "generation-api", testMatch: /api\.generation/ },
          { name: "generation-ui", testMatch: /ui\.generation/, use: { viewport: { width: 1280, height: 800 } } },
        ]
      : []),
  ],
  webServer: {
    command: "node e2e/instance.mjs",
    url: `http://127.0.0.1:${port}/fokus/api/me`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
