import "server-only";

import type { SessionUser } from "@/features/auth/schemas/auth";
import type { Trip } from "@/features/trips/schemas/trip";
import { getAllTrips, getRegions, getStates, getTripsInState } from "@/features/trips/services/catalog";
import { currentMonthInIndia } from "@/features/trips/utils/trip-facets";
import { filterTrips, parseTripSearch, type TripSearch } from "@/features/trips/utils/trip-search";
import { progressService } from "@/server/services/progress-service";

export type ResolvedTripSearch = {
  /** The search with unknown or impossible values dropped. */
  search: TripSearch;
  completedIds: ReadonlySet<string>;
  currentMonth: number;
  matches: Trip[];
};

/**
 * One definition of "which trips match these URL params", shared by /trips and
 * /trips/random. Unknown regions or states are ignored, a state implies its
 * region, and the done/not-done filter needs a signed-in user.
 * `now` must be read at request time by the caller.
 */
export async function resolveTripSearch(
  params: Record<string, string | string[] | undefined>,
  user: SessionUser | null,
  now: Date,
): Promise<ResolvedTripSearch> {
  const raw = parseTripSearch(params);
  const state = getStates().includes(raw.state) ? raw.state : "";
  const stateRegion = state ? getTripsInState(state)[0]?.region : undefined;
  const region = stateRegion ?? (getRegions().includes(raw.region) ? raw.region : "");
  const search: TripSearch = { ...raw, state, region, status: user ? raw.status : "all" };

  const completedIds = new Set(user ? (await progressService.getSnapshot(user.id)).completedTripIds : []);
  const currentMonth = currentMonthInIndia(now);
  return {
    search,
    completedIds,
    currentMonth,
    matches: filterTrips(getAllTrips(), completedIds, search, currentMonth),
  };
}
