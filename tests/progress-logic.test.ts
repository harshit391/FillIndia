import { describe, expect, it } from "vitest";

import { computeProgressStats } from "@/features/progress/utils/progress-stats";
import { filterChecklist } from "@/features/trip-map/utils/checklist-filter";
import { zoneStateCss } from "@/features/trip-map/utils/zone-state-css";
import type { TripSummary } from "@/features/trips/types";
import { parseTripSearch, searchTrips, tripSearchHref } from "@/features/trips/utils/trip-search";
import { getAllTrips } from "@/features/trips/services/catalog";

const trip = (id: string, state: string, region: string, name = id): TripSummary => ({
  id,
  state,
  region,
  name,
  places: [name],
  duration: "2 days",
  bestMonths: "Oct–Mar",
  experience: "",
  color: "#000000",
});

const sample = [
  trip("KA-01", "Karnataka", "South India", "Coorg – Madikeri"),
  trip("KA-02", "Karnataka", "South India", "Hampi – Anegundi"),
  trip("GA-01", "Goa", "West India", "Old Goa – Panjim"),
];

describe("computeProgressStats", () => {
  it("counts overall, per region and per state, ignoring unknown ids", () => {
    const stats = computeProgressStats(sample, new Set(["KA-02", "ZZ-99"]));
    expect(stats).toMatchObject({ total: 3, completed: 1 });
    expect(stats.ratio).toBeCloseTo(1 / 3);
    expect(stats.byRegion).toEqual([
      { name: "South India", total: 2, completed: 1, ratio: 0.5 },
      { name: "West India", total: 1, completed: 0, ratio: 0 },
    ]);
    expect(stats.byState.map((s) => s.name)).toEqual(["Karnataka", "Goa"]);
  });

  it("handles an empty catalogue", () => {
    expect(computeProgressStats([], new Set()).ratio).toBe(0);
  });
});

describe("filterChecklist", () => {
  it("groups by state and keeps whole-state totals while filtering", () => {
    const groups = filterChecklist(sample, new Set(["KA-01"]), "hampi", "all");
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ state: "Karnataka", total: 2, completed: 1 });
    expect(groups[0]!.trips.map((t) => t.id)).toEqual(["KA-02"]);
  });

  it("filters by status", () => {
    const done = filterChecklist(sample, new Set(["GA-01"]), "", "completed");
    expect(done.flatMap((g) => g.trips.map((t) => t.id))).toEqual(["GA-01"]);
    const todo = filterChecklist(sample, new Set(["GA-01"]), "", "remaining");
    expect(todo.flatMap((g) => g.trips.map((t) => t.id))).toEqual(["KA-01", "KA-02"]);
  });

  it("matches every search word, ignoring case and accents", () => {
    const groups = filterChecklist(
      [trip("TN-01", "Tamil Nadu", "South India", "Kodaikānal Hills")],
      new Set(),
      "KODAIKANAL hills",
      "all",
    );
    expect(groups).toHaveLength(1);
  });
});

describe("zoneStateCss", () => {
  it("fills completed zones and outlines the selected one", () => {
    const css = zoneStateCss(["KA-01", "GA-01"], "KA-02");
    expect(css).toContain(
      '[data-trip-id="KA-01"],[data-map="interactive"] .trip-zone[data-trip-id="GA-01"]{fill:var(--zone-color)}',
    );
    expect(css).toContain('[data-trip-id="KA-02"]{stroke:');
  });

  it("drops ids that could inject CSS", () => {
    const css = zoneStateCss(['KA-01"]{}body{display:none}', "KA-01"], '"]{}');
    expect(css).not.toContain("display");
    expect(css).toContain('"KA-01"');
  });

  it("returns an empty stylesheet when nothing is completed", () => {
    expect(zoneStateCss([], null)).toBe("");
  });

  it("can target another map on the page", () => {
    expect(zoneStateCss(["KA-01"], null, "trip")).toBe(
      '[data-map="trip"] .trip-zone[data-trip-id="KA-01"]{fill:var(--zone-color)}',
    );
  });
});

describe("trip search", () => {
  it("falls back to defaults for invalid params", () => {
    expect(parseTripSearch({ page: "-4", status: "bogus", q: ["goa", "x"] })).toEqual({
      q: "goa",
      region: "",
      state: "",
      month: "",
      length: "",
      theme: [],
      status: "all",
      page: 1,
    });
  });

  it("paginates and clamps the page number", () => {
    const all = getAllTrips();
    const result = searchTrips(all, new Set(), { ...parseTripSearch({}), page: 999 }, 1, 100);
    expect(result).toMatchObject({ totalMatches: 407, pageCount: 5, page: 5 });
    expect(result.trips).toHaveLength(7);
  });

  it("finds trips by a place in their day-by-day plan", () => {
    const result = searchTrips(getAllTrips(), new Set(), parseTripSearch({ q: "jakhu temple" }), 1);
    expect(result.trips.map((t) => t.id)).toContain("HP-01");
  });

  it("builds clean URLs", () => {
    expect(tripSearchHref({ q: "tea", status: "all", page: 1 })).toBe("/trips?q=tea");
    expect(tripSearchHref({ region: "North India", page: 2 })).toBe("/trips?region=North+India&page=2");
  });
});
