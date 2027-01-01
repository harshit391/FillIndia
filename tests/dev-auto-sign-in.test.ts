import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTempStore } from "./support/session";

vi.mock("next/server", () => ({ connection: async () => {} }));

const EMAIL = "harshitsingla1761@gmail.com";
const request = () => new Request("http://localhost:3000/api/auth/session");

let cleanUp: () => Promise<void>;

beforeEach(async () => {
  // env.ts and the dev-user cache are read at import time: start every test from fresh modules.
  vi.resetModules();
  delete (globalThis as { fillIndiaDevUser?: unknown }).fillIndiaDevUser;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(async () => {
  await cleanUp?.();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("local dev auto sign-in", () => {
  it("signs a signed-out request in as the configured email on the dev server", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_AUTO_SIGN_IN_EMAIL", EMAIL);
    ({ cleanUp } = await useTempStore());

    const { getRequestUser } = await import("@/server/auth/session");
    const first = await getRequestUser(request());
    expect(first).toMatchObject({ email: EMAIL, name: "harshitsingla1761" });
    expect((await getRequestUser(request()))?.id).toBe(first?.id);

    const { GET } = await import("@/app/api/auth/session/route");
    const body = await (await GET(request())).json();
    expect(body.data).toMatchObject({ user: { email: EMAIL }, devAutoSignIn: true });
  });

  it("reuses your existing account, and a real Google sign-in claims a placeholder", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_AUTO_SIGN_IN_EMAIL", EMAIL);
    const temp = await useTempStore();
    cleanUp = temp.cleanUp;

    const { getRequestUser } = await import("@/server/auth/session");
    const placeholder = await getRequestUser(request());
    expect((await temp.store.findByEmail(EMAIL))?.googleSub).toBe(`dev:${EMAIL}`);

    // Progress saved while testing locally...
    await temp.store.markCompleted(placeholder!.id, "KA-02", new Date());

    // ...stays with the account once you sign in with Google for real.
    const { authService } = await import("@/server/services/progress-service");
    const real = await authService.signInWithGoogle({
      sub: "google-123",
      email: EMAIL,
      name: "Harshit",
      picture: null,
    });
    expect(real.id).toBe(placeholder!.id);
    expect((await temp.store.findByEmail(EMAIL))?.googleSub).toBe("google-123");
    expect((await temp.store.read(real.id)).completed.has("KA-02")).toBe(true);
    expect(await temp.store.count()).toBe(1);
  });

  it("is ignored outside the dev server (tests)", async () => {
    vi.stubEnv("DEV_AUTO_SIGN_IN_EMAIL", EMAIL);
    ({ cleanUp } = await useTempStore());
    const { getRequestUser } = await import("@/server/auth/session");
    expect(await getRequestUser(request())).toBeNull();
  });

  it("is ignored by local production builds and refused on Vercel", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEV_AUTO_SIGN_IN_EMAIL", EMAIL);
    ({ cleanUp } = await useTempStore());
    const { getRequestUser } = await import("@/server/auth/session");
    expect(await getRequestUser(request())).toBeNull();

    vi.resetModules();
    vi.stubEnv("VERCEL", "1");
    await expect(import("@/env")).rejects.toThrow(/must never be set in production/);
  });
});
