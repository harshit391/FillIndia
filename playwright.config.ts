import { defineConfig, devices } from "@playwright/test";

import { E2E_BASE_URL, E2E_PORT, E2E_SESSION_SECRET, E2E_STORE_FILE } from "./tests/e2e/constants";

export default defineConfig({
  testDir: "tests/e2e",
  // Tests share one progress store, so run them one at a time.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: E2E_BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    // Requires `npm run build` first.
    command: `npm run start -- -p ${E2E_PORT} -H 127.0.0.1`,
    url: `${E2E_BASE_URL}/api/health`,
    reuseExistingServer: false,
    // These override anything in .env.local, so tests never touch Supabase or real credentials.
    env: {
      PROGRESS_STORE: "file",
      // Each run gets its own empty store, so tests never touch real data.
      PROGRESS_FILE_PATH: E2E_STORE_FILE,
      SUPABASE_URL: "",
      SUPABASE_SECRET_KEY: "",
      DEV_AUTO_SIGN_IN_EMAIL: "",
      APP_URL: E2E_BASE_URL,
      SESSION_SECRET: E2E_SESSION_SECRET,
      // Dummy client: tests only check the redirect to Google, never complete it.
      GOOGLE_CLIENT_ID: "e2e-client-id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "e2e-client-secret",
      LOG_LEVEL: "warn",
    },
  },
});
