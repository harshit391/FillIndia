import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { JsonFileProgressRepository } from "@/server/repositories/progress-repository";

// Point the service's shared repository at a temp file before the routes load.
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "fillindia-api-"));
  (globalThis as { progressRepository?: unknown }).progressRepository = new JsonFileProgressRepository(
    path.join(dir, "progress.json"),
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const listRoute = () => import("@/app/api/progress/route");
const tripRoute = () => import("@/app/api/progress/[tripId]/route");

function put(tripId: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost:3000/api/progress/${tripId}`, {
    method: "PUT",
    headers: { "content-type": "application/json", host: "localhost:3000", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const ctx = (tripId: string) => ({ params: Promise.resolve({ tripId }) });

describe("PUT /api/progress/:tripId", () => {
  it("marks a trip completed and is reflected in GET /api/progress", async () => {
    const { PUT } = await tripRoute();
    const res = await PUT(put("KA-02", { completed: true }), ctx("KA-02"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { data } = await res.json();
    expect(data).toMatchObject({ tripId: "KA-02", completed: true });

    const { GET } = await listRoute();
    const list = await (await GET(new Request("http://localhost:3000/api/progress"))).json();
    expect(list.data.completedTripIds).toEqual(["KA-02"]);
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
    ["extra fields", "KA-02", { completed: true, admin: true }, {}, 400, "bad_request"],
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
    const res = await PUT(put("GA-01", { completed: true }, { origin: "http://localhost:3000" }), ctx("GA-01"));
    expect(res.status).toBe(200);
  });
});
