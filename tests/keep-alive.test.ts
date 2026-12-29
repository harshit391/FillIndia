import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Route handlers call connection() to opt out of prerendering; outside Next.js
// there is no request scope, so make it a no-op here.
vi.mock("next/server", () => ({ connection: async () => {} }));

const url = process.env.SUPABASE_TEST_URL;
const key = process.env.SUPABASE_TEST_SECRET_KEY;
const AUTH = { authorization: `Bearer ${process.env.CRON_SECRET}` };

beforeAll(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const call = async (headers: Record<string, string> = {}) => {
  const { GET } = await import("@/app/api/cron/keep-alive/route");
  return GET(new Request("http://localhost:3000/api/cron/keep-alive", { headers }));
};

describe("GET /api/cron/keep-alive", () => {
  it.each([
    ["no Authorization header", {}],
    ["a wrong secret", { authorization: "Bearer not-the-secret-000" }],
    ["the secret without Bearer", { authorization: process.env.CRON_SECRET! }],
  ])("rejects %s", async (_label, headers) => {
    const res = await call(headers);
    expect(res.status).toBe(401);
  });

  it("skips the ping when progress is not stored in Supabase", async () => {
    const res = await call(AUTH);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "skipped" });
  });
});

/** Runs the real ping against your Supabase project when .env.local has the keys. Read-only. */
describe.skipIf(!url || !key)("GET /api/cron/keep-alive (live Supabase)", () => {
  it("queries Supabase and reports ok", async () => {
    vi.resetModules();
    vi.stubEnv("PROGRESS_STORE", "supabase");
    vi.stubEnv("SUPABASE_URL", url!);
    vi.stubEnv("SUPABASE_SECRET_KEY", key!);
    delete (globalThis as { fillIndiaRepositories?: unknown }).fillIndiaRepositories;

    const res = await call(AUTH);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", store: "supabase" });
  });
});
