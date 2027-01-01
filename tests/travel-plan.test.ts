import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { UpdateTravelPlanSchema } from "@/features/plan/schemas/plan";
import { addAsNext, addToEnd, placeAt, removeFromPlan } from "@/features/plan/utils/plan-order";
import { getAllTrips } from "@/features/trips/services/catalog";
import type { JsonFileStore } from "@/server/repositories/json-file-store";

import { sessionCookie, useTempStore } from "./support/session";

// Route handlers call connection() to opt out of prerendering; outside Next.js it is a no-op.
vi.mock("next/server", () => ({ connection: async () => {} }));

describe("plan order", () => {
  const plan = ["KA-01", "GA-01", "KL-01"] as const;

  it("adds a trip as the next one or at the end", () => {
    expect(addAsNext(plan, "HP-01")).toEqual(["HP-01", "KA-01", "GA-01", "KL-01"]);
    expect(addToEnd(plan, "HP-01")).toEqual(["KA-01", "GA-01", "KL-01", "HP-01"]);
  });

  it("moves a trip that is already planned instead of duplicating it", () => {
    expect(addAsNext(plan, "KL-01")).toEqual(["KL-01", "KA-01", "GA-01"]);
    expect(addToEnd(plan, "KA-01")).toEqual(["GA-01", "KL-01", "KA-01"]);
  });

  it("moves up, down and clamps out-of-range positions", () => {
    expect(placeAt(plan, "GA-01", 0)).toEqual(["GA-01", "KA-01", "KL-01"]);
    expect(placeAt(plan, "GA-01", 2)).toEqual(["KA-01", "KL-01", "GA-01"]);
    expect(placeAt(plan, "KA-01", -1)).toEqual(plan);
    expect(placeAt(plan, "KL-01", 99)).toEqual(plan);
  });

  it("removes a trip, and Undo puts it back where it was", () => {
    const removed = removeFromPlan(plan, "GA-01");
    expect(removed).toEqual(["KA-01", "KL-01"]);
    expect(placeAt(removed, "GA-01", 1)).toEqual(plan);
  });

  it("never changes the input", () => {
    const copy = [...plan];
    addAsNext(copy, "HP-01");
    placeAt(copy, "KL-01", 0);
    removeFromPlan(copy, "KA-01");
    expect(copy).toEqual(plan);
  });
});

describe("UpdateTravelPlanSchema", () => {
  it("rejects duplicates, bad IDs, extra fields and oversized plans", () => {
    expect(UpdateTravelPlanSchema.safeParse({ tripIds: ["KA-01", "KA-01"] }).success).toBe(false);
    expect(UpdateTravelPlanSchema.safeParse({ tripIds: ["not-a-trip"] }).success).toBe(false);
    expect(UpdateTravelPlanSchema.safeParse({ tripIds: [], extra: 1 }).success).toBe(false);
    const ids = getAllTrips().map((t) => t.id);
    expect(UpdateTravelPlanSchema.safeParse({ tripIds: ids.slice(0, 100) }).success).toBe(true);
    expect(UpdateTravelPlanSchema.safeParse({ tripIds: ids.slice(0, 101) }).success).toBe(false);
  });
});

describe("/api/plan", () => {
  let store: JsonFileStore;
  let cleanUp: () => Promise<void>;
  let ownerCookie: string;
  let otherCookie: string;

  beforeAll(async () => {
    ({ store, cleanUp } = await useTempStore());
    const signUp = async (sub: string) => {
      const { user } = await store.upsertGoogleUser(
        { sub, email: `${sub}@example.com`, name: sub, picture: null },
        new Date(),
      );
      return sessionCookie(user);
    };
    ownerCookie = await signUp("owner");
    otherCookie = await signUp("other");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterAll(async () => {
    await cleanUp();
    vi.restoreAllMocks();
  });

  const route = () => import("@/app/api/plan/route");
  const BASE = "http://localhost:3000/api/plan";
  const get = (cookie?: string) => new Request(BASE, { headers: cookie ? { cookie } : {} });
  const put = (body: unknown, cookie = ownerCookie) =>
    new Request(BASE, {
      method: "PUT",
      headers: { "content-type": "application/json", host: "localhost:3000", cookie },
      body: JSON.stringify(body),
    });

  it("needs a signed-in user", async () => {
    const { GET, PUT } = await route();
    expect((await GET(get())).status).toBe(401);
    expect((await PUT(put({ tripIds: [] }, ""))).status).toBe(401);
  });

  it("starts empty", async () => {
    const { GET } = await route();
    const res = await GET(get(ownerCookie));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).data).toEqual({ tripIds: [] });
  });

  it("saves the list in the given order, per user", async () => {
    const { GET, PUT } = await route();
    const res = await PUT(put({ tripIds: ["KL-01", "KA-02", "GA-01"] }));
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual({ tripIds: ["KL-01", "KA-02", "GA-01"] });

    await PUT(put({ tripIds: ["GA-01", "KL-01", "KA-02"] }));
    expect((await (await GET(get(ownerCookie))).json()).data.tripIds).toEqual(["GA-01", "KL-01", "KA-02"]);
    expect((await (await GET(get(otherCookie))).json()).data.tripIds).toEqual([]);
  });

  it("rejects unknown trips and invalid lists without changing the plan", async () => {
    const { GET, PUT } = await route();
    expect((await PUT(put({ tripIds: ["ZZ-99"] }))).status).toBe(404);
    expect((await PUT(put({ tripIds: ["KA-02", "KA-02"] }))).status).toBe(400);
    expect((await PUT(put({ tripIds: "KA-02" }))).status).toBe(400);
    expect((await (await GET(get(ownerCookie))).json()).data.tripIds).toEqual(["GA-01", "KL-01", "KA-02"]);
  });

  it("rejects cross-origin writes", async () => {
    const { PUT } = await route();
    const req = put({ tripIds: [] });
    req.headers.set("origin", "https://evil.example");
    expect((await PUT(req)).status).toBe(403);
  });

  it("accepts a full plan of 100 trips", async () => {
    const { PUT } = await route();
    const ids = getAllTrips()
      .map((t) => t.id)
      .slice(0, 100);
    const res = await PUT(put({ tripIds: ids }));
    expect(res.status).toBe(200);
    expect((await res.json()).data.tripIds).toHaveLength(100);
  });
});
