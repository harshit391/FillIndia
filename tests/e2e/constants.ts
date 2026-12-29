import { tmpdir } from "node:os";
import path from "node:path";

/** Values the e2e server is started with (see playwright.config.ts). Not real secrets. */
export const E2E_SESSION_SECRET = "e2e-session-secret-at-least-32-characters-long";
export const E2E_PORT = 3200;
export const E2E_BASE_URL = `http://127.0.0.1:${E2E_PORT}`;

/**
 * The e2e server's JSON store. Fixed once per run via an env var, because the
 * config is loaded by both the runner and its workers (which inherit the env).
 */
process.env.FILLINDIA_E2E_STORE ??= path.join(tmpdir(), `fillindia-e2e-${Date.now()}.json`);
export const E2E_STORE_FILE = process.env.FILLINDIA_E2E_STORE;
