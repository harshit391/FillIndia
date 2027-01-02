import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getAllTrips, getTripById } from "@/features/trips/services/catalog";
import { currentMonthInIndia, facetsOf, lengthOf, parseGoodMonths, themesOf } from "@/features/trips/utils/trip-facets";
import {
  activeFilters,
  filterTrips,
  MAX_SEEN,
  parseSeen,
  parseTripSearch,
  tripSearchHref,
} from "@/features/trips/utils/trip-search";

import { alice, sessionCookie, useTempStore } from "./support/session";

vi.mock("next/server", () => ({ connection: async () => {} }));

const months = (text: string) => [...parseGoodMonths(text)].sort((a, b) => a - b);

describe("parseGoodMonths", () => {
  it.each([
    ["Oct–Mar", [1, 2, 3, 10, 11, 12]],
    ["Mar–Jun, Oct–Nov", [3, 4, 5, 6, 10, 11]],
    ["May–Jun, Oct", [5, 6, 10]],
    ["Oct–Mar (Jul–Sep for waterfalls)", [1, 2, 3, 7, 8, 9, 10, 11, 12]],
    ["Permit-dependent; Dec–Mar if allowed", [1, 2, 3, 12]],
    ["Jun-Sep (permit needed)", [6, 7, 8, 9]],
  ])("%s", (text, expected) => {
    expect(months(text)).toEqual(expected);
  });

  it("finds good months for every trip in the catalogue", () => {
    for (const trip of getAllTrips()) expect(parseGoodMonths(trip.bestMonths).size).toBeGreaterThan(0);
  });
});

describe("trip length and interests", () => {
  it.each([
    ["2 days", "2"],
    ["2–3 days", "2-3"],
    ["3 days", "3"],
    ["3 days minimum, longer recommended", "3"],
  ])("%s -> %s", (duration, expected) => {
    expect(lengthOf(duration)).toBe(expected);
  });

  it("tags trips by interest from their description", () => {
    expect(themesOf({ name: "Jaipur – Amber Fort", experience: "forts and palaces" })).toContain("heritage");
    expect(themesOf({ name: "Sundarbans", experience: "mangrove ecology" })).toContain("wildlife");
    expect(themesOf({ name: "Varkala", experience: "cliff beaches" })).toContain("beaches");
  });

  it("gives every trip at least one interest", () => {
    for (const trip of getAllTrips()) expect(facetsOf(trip).themes.length).toBeGreaterThan(0);
  });

  it("uses India's date for 'this month'", () => {
    // 20:00 UTC on 31 Dec is already 1 Jan in India.
    expect(currentMonthInIndia(new Date("2026-12-31T20:00:00Z"))).toBe(1);
  });
});

describe("filtering", () => {
  const trips = getAllTrips();
  const ids = (params: Record<string, string | string[]>, month = 1) =>
    filterTrips(trips, new Set(), parseTripSearch(params), month).map((t) => t.id);

  it("combines month, length, interests and state", () => {
    const result = ids({ month: "11", length: "2", theme: ["heritage"] });
    expect(result.length).toBeGreaterThan(0);
    for (const id of result) {
      const facets = facetsOf(getTripById(id)!);
      expect(facets.months.has(11)).toBe(true);
      expect(facets.length).toBe("2");
      expect(facets.themes).toContain("heritage");
    }
    expect(ids({ state: "Goa" }).every((id) => id.startsWith("GA-"))).toBe(true);
  });

  it("shows flexible 2–3 day trips under both 2–3 days and 3 days or more", () => {
    const lengths = (length: string) => new Set(ids({ length }).map((id) => facetsOf(getTripById(id)!).length));
    expect(lengths("2")).toEqual(new Set(["2"]));
    expect(lengths("2-3")).toEqual(new Set(["2", "2-3"]));
    expect(lengths("3")).toEqual(new Set(["2-3", "3"]));
    expect(ids({ length: "2-3" })).toHaveLength(278);
    expect(ids({ length: "3" })).toHaveLength(276);
  });

  it("matches any of several interests", () => {
    const either = new Set(ids({ theme: ["beaches", "wildlife"] }));
    for (const id of ids({ theme: ["beaches"] })) expect(either.has(id)).toBe(true);
    for (const id of ids({ theme: ["wildlife"] })) expect(either.has(id)).toBe(true);
  });

  it("resolves month=now with the current month", () => {
    expect(ids({ month: "now" }, 7)).toEqual(ids({ month: "7" }));
  });

  it("ignores unknown interests and values", () => {
    expect(parseTripSearch({ theme: ["heritage", "bogus", "heritage"], length: "9", month: "13" })).toMatchObject({
      theme: ["heritage"],
      length: "",
      month: "",
    });
  });

  it("builds removable chips that keep the other filters", () => {
    const search = parseTripSearch({ month: "now", theme: ["heritage", "wildlife"], length: "2", page: "3" });
    const chips = activeFilters(search, 1);
    expect(chips.map((c) => c.label)).toEqual([
      "Good now (January)",
      "Weekend (2 days)",
      "Heritage & forts",
      "Wildlife & birds",
    ]);
    expect(chips.find((c) => c.key === "theme-heritage")?.removeHref).toBe(
      tripSearchHref({ ...search, page: 1, theme: ["wildlife"] }),
    );
  });
});

describe("GET /trips/random", () => {
  let cleanUp: () => Promise<void>;
  beforeAll(async () => {
    ({ cleanUp } = await useTempStore());
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterAll(async () => {
    await cleanUp();
    vi.restoreAllMocks();
  });

  const call = async (query: string, cookie?: string) => {
    const { GET } = await import("@/app/trips/random/route");
    return GET(new Request(`http://localhost:3000/trips/random?${query}`, { headers: cookie ? { cookie } : {} }));
  };

  it("sends you to a random trip that matches the filters", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const res = await call("state=Goa&length=2");
      expect(res.status).toBe(303);
      const id = new URL(res.headers.get("location")!).pathname.replace("/trips/", "");
      expect(getTripById(id)?.state).toBe("Goa");
      expect(lengthOf(getTripById(id)!.duration)).toBe("2");
      seen.add(id);
    }
    expect(isNoStore(await call("state=Goa"))).toBe(true);
    expect(seen.size).toBeGreaterThan(1);
  });

  it("accepts the filter form as submitted, empty fields included", async () => {
    const res = await call("q=&month=&length=2&region=&state=Goa&status=all");
    const id = new URL(res.headers.get("location")!).pathname.replace("/trips/", "");
    expect(getTripById(id)?.state).toBe("Goa");
  });

  it("returns to the list when nothing matches", async () => {
    const res = await call("q=definitely-not-a-place");
    expect(res.headers.get("location")).toBe("http://localhost:3000/trips?q=definitely-not-a-place&surprise=none");
  });

  it("can skip trips you've already done", async () => {
    const { createProgressService } = await import("@/server/services/progress-service");
    const goa = getAllTrips().filter((t) => t.state === "Goa");
    for (const trip of goa.slice(1)) await createProgressService().setTripCompletion(alice.id, trip.id, true);
    const res = await call("state=Goa&status=remaining", await sessionCookie(alice));
    expect(pickedId(res)).toBe(goa[0]!.id);
  });

  it("skips trips you've already done by default, as the form submits it", async () => {
    const goa = getAllTrips().filter((t) => t.state === "Goa");
    const cookie = await sessionCookie(alice);
    for (let i = 0; i < 10; i++) {
      for (const query of ["state=Goa", "state=Goa&status=all"]) {
        const res = await call(query, cookie);
        expect(pickedId(res)).toBe(goa[0]!.id);
      }
    }
  });

  it("still picks done trips when you ask for them", async () => {
    const res = await call("state=Goa&status=completed", await sessionCookie(alice));
    const id = new URL(res.headers.get("location")!).pathname.replace("/trips/", "");
    expect(id).not.toBe(getAllTrips().find((t) => t.state === "Goa")!.id);
    expect(getTripById(id)?.state).toBe("Goa");
  });

  it("keeps the filters and the trips suggested so far on the trip page", async () => {
    const res = await call("state=Goa&length=2");
    const location = new URL(res.headers.get("location")!);
    expect(location.searchParams.get("state")).toBe("Goa");
    expect(location.searchParams.get("length")).toBe("2");
    expect(location.searchParams.get("surprise")).toBe("1");
    expect(location.searchParams.get("seen")).toBe(pickedId(res));
  });

  it("Suggest another never repeats a trip until every match has been shown", async () => {
    const goa = getAllTrips().filter((t) => t.state === "Goa");
    let seen = "";
    const picked: string[] = [];
    for (let i = 0; i < goa.length; i++) {
      const res = await call(`state=Goa${seen ? `&seen=${seen}` : ""}`);
      picked.push(pickedId(res));
      seen = new URL(res.headers.get("location")!).searchParams.get("seen")!;
    }
    expect(new Set(picked).size).toBe(goa.length);
    expect(seen.split(",")).toEqual(picked);

    // Then a new round starts, never with the trip that is on screen.
    for (let i = 0; i < 10; i++) {
      const res = await call(`state=Goa&seen=${seen}`);
      expect(pickedId(res)).not.toBe(picked.at(-1));
      expect(new URL(res.headers.get("location")!).searchParams.get("seen")).toBe(pickedId(res));
    }
  });

  it("explains when every matching trip is already done", async () => {
    const { createProgressService } = await import("@/server/services/progress-service");
    const goa = getAllTrips().filter((t) => t.state === "Goa");
    await createProgressService().setTripCompletion(alice.id, goa[0]!.id, true);
    const res = await call("state=Goa", await sessionCookie(alice));
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/trips?region=West+India&state=Goa&status=remaining&surprise=none",
    );
  });
});

function pickedId(res: Response) {
  return new URL(res.headers.get("location")!).pathname.replace("/trips/", "");
}

function isNoStore(res: Response) {
  return res.headers.get("cache-control") === "no-store";
}

describe("parseSeen", () => {
  it("keeps valid trip IDs once, in order, and only the most recent ones", () => {
    expect(parseSeen("KA-01,GA-02,KA-01,nope,<x>")).toEqual(["KA-01", "GA-02"]);
    expect(parseSeen(["HP-01,KL-02", "ignored"])).toEqual(["HP-01", "KL-02"]);
    expect(parseSeen(undefined)).toEqual([]);
    const many = Array.from({ length: 80 }, (_, i) => `KA-${String(i).padStart(2, "0")}`).join(",");
    const parsed = parseSeen(many);
    expect(parsed).toHaveLength(MAX_SEEN);
    expect(parsed.at(-1)).toBe("KA-79");
  });
});
