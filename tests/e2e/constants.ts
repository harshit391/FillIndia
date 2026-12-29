/** Values the e2e server is started with (see playwright.config.ts). Not real secrets. */
export const E2E_SESSION_SECRET = "e2e-session-secret-at-least-32-characters-long";
export const E2E_PORT = 3200;
export const E2E_BASE_URL = `http://127.0.0.1:${E2E_PORT}`;
