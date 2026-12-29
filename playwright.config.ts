import { tmpdir } from "node:os";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;
// Each run gets its own empty progress store, so tests never touch real data.
const progressFile = path.join(tmpdir(), `fillindia-e2e-${Date.now()}.json`);

export default defineConfig({
  testDir: "tests/e2e",
  // Tests share one progress store, so run them one at a time.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // Requires `npm run build` first.
    command: `npm run start -- -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    env: { PROGRESS_FILE_PATH: progressFile, LOG_LEVEL: "warn" },
  },
});
