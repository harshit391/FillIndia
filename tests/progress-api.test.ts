import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { alice, bob, sessionCookie, useTempStore } from "./support/session";

// Route handlers call connection() to opt out of prerendering; outside Next.js
// there is no request scope, so make it a no-op here.
vi.mock("next/server", () => ({ connection: async () => {} }));

let cleanUp: () => Promise<void>;
let aliceCookie: string;
let bobCookie: string;

beforeAll(async () => {
  ({ cleanUp } = await useTempStore());
  aliceCookie = await sessionCookie(alice);
  bobCookie = await sessionCookie(bob);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterAll(async () => {
  await cleanUp();
  vi.restoreAllMocks();
});

const listRoute = () => import("@/app/api/progress/route");
const tripRoute = () => import("@/app/api/progress/[tripId]/route");

const BASE = "http://localhost:3000";

function put(tripId: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${BASE}/api/progress/${tripId}`, {
    method: "PUT",
    headers: { "content-type": "application/json", host: "localhost:3000", cookie: aliceCookie, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const list = (cookie?: string) => new Request(`${BASE}/api/progress`, { headers: cookie ? { cookie } : {} });

const ctx = (tripId: string) => ({ params: Promise.resolve({ tripId }) });

describe("signed out", () => {
  it("cannot read or change progress", async () => {
    const { GET } = await listRoute();
    expect((await GET(list())).status).toBe(401);

    const { PUT } = await tripRoute();
    const res = await PUT(put("KA-02", { completed: true }, { cookie: "" }), ctx("KA-02"));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
  });

  it("rejects a forged session cookie", async () => {
    const { GET } = await listRoute();
    const forged = aliceCookie.slice(0, -4) + "AAAA";
    expect((await GET(list(forged))).status).toBe(401);
  });
});

describe("PUT /api/progress/:tripId", () => {
  it("marks a trip completed for the signed-in user", async () => {
    const { PUT } = await tripRoute();
    const res = await PUT(put("KA-02", { completed: true }), ctx("KA-02"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).data).toMatchObject({ tripId: "KA-02", completed: true });

    const { GET } = await listRoute();
    const body = await (await GET(list(aliceCookie))).json();
    expect(body.data.completedTripIds).toEqual(["KA-02"]);
  });

  it("keeps each user's progress separate", async () => {
    const { PUT } = await tripRoute();
    await PUT(put("GA-02", { completed: true }, { cookie: bobCookie }), ctx("GA-02"));

    const { GET } = await listRoute();
    const aliceIds = (await (await GET(list(aliceCookie))).json()).data.completedTripIds;
    const bobIds = (await (await GET(list(bobCookie))).json()).data.completedTripIds;
    expect(aliceIds).toEqual(["KA-02"]);
    expect(bobIds).toEqual(["GA-02"]);

    // Bob un-ticking KA-02 does not touch Alice's KA-02.
    await PUT(put("KA-02", { completed: false }, { cookie: bobCookie }), ctx("KA-02"));
    expect((await (await GET(list(aliceCookie))).json()).data.completedTripIds).toEqual(["KA-02"]);
  });

  it("is idempotent", async () => {
    const { PUT } = await tripRoute();
    const a = await (await PUT(put("KA-02", { completed: true }), ctx("KA-02"))).json();
    const b = await (await PUT(put("KA-02", { completed: true }), ctx("KA-02"))).json();
    expect(b.data.completedAt).toBe(a.data.completedAt);
  });

  it.each([
    ["an invalid id", "../etc", { completed: true }, {}, 400, "bad_request"],
    ["an unknown trip", "ZZ-99", { completed: true }, {}, 404, "not_found"],
    ["a wrong body shape", "KA-02", { completed: "yes" }, {}, 400, "bad_request"],
    ["extra fields", "KA-02", { completed: true, userId: bob.id }, {}, 400, "bad_request"],
    ["malformed JSON", "KA-02", "{", {}, 400, "bad_request"],
    [
      "a non-JSON content type",
      "KA-02",
      { completed: true },
      { "content-type": "text/plain" },
      415,
      "unsupported_media_type",
    ],
    ["a cross-origin request", "KA-02", { completed: true }, { origin: "https://evil.example" }, 403, "forbidden"],
    ["an oversized body", "KA-02", { completed: true, pad: "x".repeat(2000) }, {}, 413, "payload_too_large"],
  ])("rejects %s", async (_label, tripId, body, headers, status, code) => {
    const { PUT } = await tripRoute();
    const res = await PUT(put(tripId, body, headers), ctx(tripId));
    expect(res.status).toBe(status);
    expect((await res.json()).error.code).toBe(code);
  });

  it("accepts a same-origin browser request", async () => {
    const { PUT } = await tripRoute();
    const res = await PUT(put("GA-01", { completed: true }, { origin: BASE }), ctx("GA-01"));
    expect(res.status).toBe(200);
  });
});
