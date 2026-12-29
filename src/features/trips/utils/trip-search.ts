import { z } from "zod";

import type { Trip } from "@/features/trips/schemas/trip";

export const TRIPS_PAGE_SIZE = 24;

const firstValue = (value: unknown) => (Array.isArray(value) ? value[0] : value);

/**
 * URL search params for /trips. Invalid values fall back to defaults instead
 * of erroring, so a hand-edited or stale URL still shows a useful page.
 */
export const TripSearchSchema = z.object({
  q: z.preprocess(firstValue, z.string().trim().max(100).catch("")).default(""),
  region: z.preprocess(firstValue, z.string().max(60).catch("")).default(""),
  status: z.preprocess(firstValue, z.enum(["all", "remaining", "completed"]).catch("all")).default("all"),
  page: z.preprocess(firstValue, z.coerce.number().int().min(1).max(1000).catch(1)).default(1),
});

export type TripSearch = z.infer<typeof TripSearchSchema>;

export function parseTripSearch(params: Record<string, string | string[] | undefined>): TripSearch {
  return TripSearchSchema.parse(params);
}

function normalise(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export type TripSearchResult = {
  trips: Trip[];
  totalMatches: number;
  page: number;
  pageCount: number;
};

export function searchTrips(
  trips: readonly Trip[],
  completedIds: ReadonlySet<string>,
  search: TripSearch,
  pageSize = TRIPS_PAGE_SIZE,
): TripSearchResult {
  const terms = normalise(search.q).split(/\s+/).filter(Boolean);

  const matches = trips.filter((trip) => {
    if (search.region && trip.region !== search.region) return false;
    const completed = completedIds.has(trip.id);
    if (search.status === "completed" && !completed) return false;
    if (search.status === "remaining" && completed) return false;
    if (terms.length === 0) return true;
    const haystack = normalise(`${trip.id} ${trip.state} ${trip.name} ${trip.experience}`);
    return terms.every((term) => haystack.includes(term));
  });

  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(search.page, pageCount);
  return {
    trips: matches.slice((page - 1) * pageSize, page * pageSize),
    totalMatches: matches.length,
    page,
    pageCount,
  };
}

/** Builds a /trips URL for the given search, omitting defaults. */
export function tripSearchHref(search: Partial<TripSearch>): string {
  const params = new URLSearchParams();
  if (search.q) params.set("q", search.q);
  if (search.region) params.set("region", search.region);
  if (search.status && search.status !== "all") params.set("status", search.status);
  if (search.page && search.page > 1) params.set("page", String(search.page));
  const query = params.toString();
  return query ? `/trips?${query}` : "/trips";
}
