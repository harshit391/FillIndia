import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { defineConfig } from "vitest/config";

// Only the live Supabase test reads these, under separate names, so the
// rest of the suite always runs against the local file store.
const local = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // `server-only` throws outside React Server Components; tests run server code directly.
      "server-only": path.resolve(import.meta.dirname, "tests/support/empty-module.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      SUPABASE_TEST_URL: local.SUPABASE_URL ?? "",
      SUPABASE_TEST_SECRET_KEY: local.SUPABASE_SECRET_KEY ?? "",
      // Test-only values; no real Google calls are made in unit tests.
      SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars",
      GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "test-client-secret",
      APP_URL: "http://localhost:3000",
      CRON_SECRET: "test-cron-secret-123456",
    },
  },
});
