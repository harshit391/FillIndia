import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { safeReturnTo } from "@/features/auth/schemas/auth";
import { createSessionToken, verifySessionToken } from "@/server/auth/session";

import { alice, useTempStore } from "./support/session";

// Stand-in for Google: the callback's code exchange returns this profile.
const google = vi.hoisted(() => ({
  profile: { sub: "google-sub-1", email: "traveller@example.com", name: "Traveller", picture: null } as {
    sub: string;
    email: string;
    name: string;
    picture: string | null;
  },
  fail: null as null | "unverified_email" | "network",
}));

vi.mock("@/server/integrations/google/oauth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/integrations/google/oauth")>();
  return {
    ...actual,
    exchangeCodeForProfile: vi.fn(async () => {
      if (google.fail === "unverified_email") throw new actual.GoogleSignInError("unverified_email");
      if (google.fail === "network") throw new Error("network down");
      return google.profile;
    }),
  };
});

let cleanUp: () => Promise<void>;
beforeAll(async () => {
  ({ cleanUp } = await useTempStore());
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(async () => {
  await cleanUp();
  vi.restoreAllMocks();
});
beforeEach(() => {
  google.fail = null;
});

const BASE = "http://localhost:3000";

/** Cookie header made of every `Set-Cookie` name=value in a response. */
function cookiesFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

async function startLogin(returnTo = "/map") {
  const { GET } = await import("@/app/api/auth/login/route");
  return GET(new Request(`${BASE}/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`));
}

async function callback(query: string, cookie: string) {
  const { GET } = await import("@/app/api/auth/callback/route");
  return GET(new Request(`${BASE}/api/auth/callback?${query}`, { headers: { cookie } }));
}

describe("session tokens", () => {
  it("round-trips a user and rejects tampered or expired tokens", async () => {
    const now = new Date("2026-12-29T00:00:00Z");
    const token = await createSessionToken(alice, now);
    expect(await verifySessionToken(token, now)).toEqual(alice);

    expect(await verifySessionToken(`${token}x`, now)).toBeNull();
    expect(await verifySessionToken("not.a.jwt", now)).toBeNull();
    expect(await verifySessionToken(undefined, now)).toBeNull();
    const in31Days = new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000);
    expect(await verifySessionToken(token, in31Days)).toBeNull();
  });
});

describe("safeReturnTo", () => {
  it.each([
    ["/trips/KA-02", "/trips/KA-02"],
    ["/", "/"],
    ["//evil.example", "/map"],
    ["/\\evil.example", "/map"],
    ["https://evil.example", "/map"],
    ["/api/auth/logout", "/map"],
    [null, "/map"],
  ])("%s -> %s", (input, expected) => {
    expect(safeReturnTo(input)).toBe(expected);
  });
});

describe("Google sign-in flow", () => {
  it("redirects to Google with state and a PKCE challenge", async () => {
    const res = await startLogin("/trips/KA-02");
    expect(res.status).toBe(303);
    const location = new URL(res.headers.get("location")!);
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.searchParams.get("client_id")).toBe(process.env.GOOGLE_CLIENT_ID);
    expect(location.searchParams.get("redirect_uri")).toBe(`${BASE}/api/auth/callback`);
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location.searchParams.get("code_challenge")).toBeTruthy();
    expect(location.searchParams.get("scope")).toBe("openid email profile");

    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith("fillindia_oauth_state=") && c.includes("HttpOnly"))).toBe(true);
    expect(cookies.some((c) => c.startsWith("fillindia_oauth_verifier="))).toBe(true);
  });

  it("signs the user in and returns them where they started", async () => {
    const login = await startLogin("/trips/KA-02");
    const state = new URL(login.headers.get("location")!).searchParams.get("state")!;

    const res = await callback(`code=abc&state=${state}`, cookiesFrom(login));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${BASE}/trips/KA-02`);

    const session = res.headers.getSetCookie().find((c) => c.startsWith("fillindia_session="))!;
    expect(session).toContain("HttpOnly");
    expect(session).toContain("SameSite=Lax");
    const user = await verifySessionToken(session.split(";")[0]!.split("=")[1]);
    expect(user).toMatchObject({ email: "traveller@example.com", name: "Traveller" });
  });

  it("gives the same account on the next sign-in", async () => {
    const ids = [];
    for (let i = 0; i < 2; i++) {
      const login = await startLogin();
      const state = new URL(login.headers.get("location")!).searchParams.get("state")!;
      const res = await callback(`code=abc&state=${state}`, cookiesFrom(login));
      const token = res.headers.getSetCookie().find((c) => c.startsWith("fillindia_session="))!;
      ids.push((await verifySessionToken(token.split(";")[0]!.split("=")[1]))!.id);
    }
    expect(ids[0]).toBe(ids[1]);
  });

  it.each([
    ["a missing state cookie", (state: string) => `code=abc&state=${state}`, "", "state"],
    ["a mismatched state", () => "code=abc&state=forged", undefined, "state"],
    ["a cancelled consent", () => "error=access_denied", undefined, "denied"],
  ])("rejects %s", async (_label, query, cookieOverride, reason) => {
    const login = await startLogin();
    const state = new URL(login.headers.get("location")!).searchParams.get("state")!;
    const res = await callback(query(state), cookieOverride ?? cookiesFrom(login));
    expect(res.headers.get("location")).toBe(`${BASE}/sign-in?error=${reason}`);
    expect(res.headers.getSetCookie().some((c) => c.startsWith("fillindia_session=") && !c.includes("Max-Age=0"))).toBe(
      false,
    );
  });

  it.each([
    ["unverified_email", "unverified_email"],
    ["network", "failed"],
  ] as const)("reports %s from Google as %s", async (failure, reason) => {
    google.fail = failure;
    const login = await startLogin();
    const state = new URL(login.headers.get("location")!).searchParams.get("state")!;
    const res = await callback(`code=abc&state=${state}`, cookiesFrom(login));
    expect(res.headers.get("location")).toBe(`${BASE}/sign-in?error=${reason}`);
  });

  it("reports who is signed in, and signs out", async () => {
    const { GET } = await import("@/app/api/auth/session/route");
    const cookie = `fillindia_session=${await createSessionToken(alice)}`;
    const me = await (await GET(new Request(`${BASE}/api/auth/session`, { headers: { cookie } }))).json();
    expect(me.data).toEqual({ user: alice, signInAvailable: true, devAutoSignIn: false });

    const signedOut = await (await GET(new Request(`${BASE}/api/auth/session`))).json();
    expect(signedOut.data.user).toBeNull();

    const { POST } = await import("@/app/api/auth/logout/route");
    const res = await POST(
      new Request(`${BASE}/api/auth/logout`, { method: "POST", headers: { host: "localhost:3000" } }),
    );
    expect(res.headers.get("set-cookie")).toMatch(/^fillindia_session=;.*Max-Age=0/);
  });
});
