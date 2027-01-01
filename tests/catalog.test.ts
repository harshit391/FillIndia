import { describe, expect, it } from "vitest";

import { getMapGeometry, padBounds, pathBounds, unionBounds } from "@/features/trip-map/services/map-geometry";
import { getAllTrips, getRegions, getStates, getTripById } from "@/features/trips/services/catalog";

describe("trip catalogue (generated from Excel)", () => {
  const trips = getAllTrips();

  it("has all 407 trips with unique ids", () => {
    expect(trips).toHaveLength(407);
    expect(new Set(trips.map((t) => t.id)).size).toBe(407);
  });

  it("covers 28 states and 8 union territories", () => {
    const states = getStates();
    expect(states).toHaveLength(36);
    const uts = new Set(trips.filter((t) => t.isUnionTerritory).map((t) => t.state));
    expect(uts.size).toBe(8);
  });

  it("keeps regions in catalogue order", () => {
    expect(getRegions()[0]).toBe("North India");
    expect(getRegions()).toContain("Islands");
  });

  it("gives every trip best months and a day-by-day plan numbered from 1", () => {
    for (const trip of trips) {
      expect(trip.bestMonths.length).toBeGreaterThan(0);
      expect(trip.itinerary.map((d) => d.day)).toEqual(trip.itinerary.map((_, i) => i + 1));
      for (const day of trip.itinerary) expect(day.stops.length).toBeGreaterThan(0);
    }
    expect(getTripById("HP-01")?.itinerary[0]).toEqual({
      day: 1,
      optional: false,
      stops: ["Shimla Mall Road", "The Ridge & Christ Church", "Lakkar Bazaar", "Jakhu Temple (evening)"],
    });
    expect(trips.some((t) => t.itinerary.some((d) => d.optional))).toBe(true);
  });

  it("looks trips up by id", () => {
    expect(getTripById("HP-01")?.name).toBe("Shimla – Kufri – Mashobra – Naldehra");
    expect(getTripById("XX-99")).toBeUndefined();
  });
});

describe("map geometry", () => {
  const geometry = getMapGeometry();

  it("has exactly one zone for every catalogue trip, and no extras", () => {
    const zoneIds = new Set(geometry.trips.map((z) => z.id));
    const tripIds = new Set(getAllTrips().map((t) => t.id));
    expect(zoneIds).toEqual(tripIds);
  });

  it("uses the same colour as the Excel colour list", () => {
    for (const zone of geometry.trips) {
      expect(zone.color.toUpperCase()).toBe(getTripById(zone.id)?.color);
    }
  });
});

describe("bounds helpers", () => {
  it("computes the bounding box of an M/L/Z path", () => {
    expect(pathBounds("M10 20L30 5L15 40Z")).toEqual({ x: 10, y: 5, width: 20, height: 35 });
  });

  it("unions and pads boxes", () => {
    const box = unionBounds([
      { x: 0, y: 0, width: 10, height: 10 },
      { x: 20, y: 5, width: 10, height: 10 },
    ]);
    expect(box).toEqual({ x: 0, y: 0, width: 30, height: 15 });
    expect(padBounds(box, 0.1)).toEqual({ x: -3, y: -3, width: 36, height: 21 });
  });
});
