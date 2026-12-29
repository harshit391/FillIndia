import "server-only";

import rawCatalog from "@/features/trips/data/catalog.json";
import { CatalogSchema, type Trip, type TripId } from "@/features/trips/schemas/trip";

/**
 * The trip catalogue is generated from the Excel workbooks by
 * `npm run data:import`. It is static, so it is validated once when the module
 * loads; a malformed catalogue fails the build instead of a user request.
 */
const catalog = CatalogSchema.parse(rawCatalog);

const tripsById = new Map<TripId, Trip>(catalog.trips.map((trip) => [trip.id, trip]));

export function getAllTrips(): readonly Trip[] {
  return catalog.trips;
}

export function getTripById(id: string): Trip | undefined {
  return tripsById.get(id);
}

export function tripExists(id: string): boolean {
  return tripsById.has(id);
}

/** Regions in catalogue order (North India first, Islands last). */
export function getRegions(): string[] {
  return [...new Set(catalog.trips.map((trip) => trip.region))];
}

/** States and union territories in catalogue order. */
export function getStates(): string[] {
  return [...new Set(catalog.trips.map((trip) => trip.state))];
}

export function getTripsInState(state: string): Trip[] {
  return catalog.trips.filter((trip) => trip.state === state);
}
