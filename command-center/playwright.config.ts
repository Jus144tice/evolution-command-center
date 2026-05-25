import { defineConfig, devices } from "@playwright/test";
import { FIXTURE_DIR } from "./e2e/global-setup";

// E2E runs against the command center pointed at a read-only fixture experiment
// (built by globalSetup). EVO_RUNNER=local + no daemon.pid means the runtime is
// reported "stopped"; the tests never start organisms, so nothing executes.
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  // Status/tree arrive via SSE; on a cold dev server the first stream can take a
  // few seconds to compile, so give live-data assertions room.
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Production build so routes are precompiled — avoids Next dev's on-demand
    // compilation racing the first test's assertions.
    command: "npm run build && npm run start",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      EVO_RUNNER: "local",
      EVO_EXPERIMENT_DIR: FIXTURE_DIR,
    },
  },
});
