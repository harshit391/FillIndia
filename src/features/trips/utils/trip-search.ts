import { z } from "zod";

import { TripIdSchema, type Trip } from "@/features/trips/schemas/trip";
import {
  facetsOf,
  LENGTHS,
  MONTH_NAMES,
  THEMES,
  lengthMatches,
  type LengthId,
  type ThemeId,
  type TripFacets,
} from "@/features/trips/utils/trip-facets";

export const TRIPS_PAGE_SIZE = 24;

const firstValue = (value: unknown) => (Array.isArray(value) ? value[0] : value);
const asList = (value: unknown) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

const THEME_IDS = THEMES.map((theme) => theme.id) as [ThemeId, ...ThemeId[]];
const LENGTH_IDS = LENGTHS.map((length) => length.id) as [LengthId, ...LengthId[]];
const MONTH_VALUES = ["now", ...MONTH_NAMES.map((_, i) => String(i + 1))] as [string, ...string[]];

/**
 * URL search params for /trips (and /trips/random). Invalid values fall back
 * to "any" instead of erroring, so a hand-edited or stale URL still shows a
 * useful page.
 */
export const TripSearchSchema = z.object({
  q: z.preprocess(firstValue, z.string().trim().max(100).catch("")).default(""),
  region: z.preprocess(firstValue, z.string().max(60).catch("")).default(""),
  state: z.preprocess(firstValue, z.string().max(80).catch("")).default(""),
  /** "" any time, "now" this month (in India), or "1"–"12". */
  month: z.preprocess(firstValue, z.enum(MONTH_VALUES).or(z.literal("")).catch("")).default(""),
  length: z.preprocess(firstValue, z.enum(LENGTH_IDS).or(z.literal("")).catch("")).default(""),
  /** Interests; a trip matches if it has any of them. */
  theme: z
    .preprocess(asList, z.array(z.unknown()))
    .transform((values) => [...new Set(values.filter((v): v is ThemeId => THEME_IDS.includes(v as ThemeId)))])
    .default([]),
  status: z.preprocess(firstValue, z.enum(["all", "remaining", "completed"]).catch("all")).default("all"),
  page: z.preprocess(firstValue, z.coerce.number().int().min(1).max(1000).catch(1)).default(1),
});

export type TripSearch = z.infer<typeof TripSearchSchema>;

export function parseTripSearch(params: Record<string, string | string[] | undefined>): TripSearch {
  return TripSearchSchema.parse(params);
}

/** Month number (1–12) a search asks for, or null for any time. */
export function searchMonth(search: Pick<TripSearch, "month">, currentMonth: number): number | null {
  if (search.month === "now") return currentMonth;
  return search.month ? Number(search.month) : null;
}

function normalise(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

// Facets are derived from static catalogue data: compute each trip's once.
const facetCache = new WeakMap<Trip, TripFacets>();
const facets = (trip: Trip) => {
  let value = facetCache.get(trip);
  if (!value) {
    value = facetsOf(trip);
    facetCache.set(trip, value);
  }
  return value;
};

/** Every trip that matches the search (no paging). `currentMonth` resolves month=now. */
export function filterTrips(
  trips: readonly Trip[],
  completedIds: ReadonlySet<string>,
  search: TripSearch,
  currentMonth: number,
): Trip[] {
  const terms = normalise(search.q).split(/\s+/).filter(Boolean);
  const month = searchMonth(search, currentMonth);

  return trips.filter((trip) => {
    if (search.region && trip.region !== search.region) return false;
    if (search.state && trip.state !== search.state) return false;

    const completed = completedIds.has(trip.id);
    if (search.status === "completed" && !completed) return false;
    if (search.status === "remaining" && completed) return false;

    const tripFacets = facets(trip);
    if (month !== null && !tripFacets.months.has(month)) return false;
    if (search.length && !lengthMatches(tripFacets.length, search.length)) return false;
    if (search.theme.length > 0 && !search.theme.some((theme) => tripFacets.themes.includes(theme))) return false;

    if (terms.length === 0) return true;
    const stops = trip.itinerary.flatMap((day) => day.stops).join(" ");
    const haystack = normalise(`${trip.id} ${trip.state} ${trip.name} ${trip.experience} ${stops}`);
    return terms.every((term) => haystack.includes(term));
  });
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
  currentMonth: number,
  pageSize = TRIPS_PAGE_SIZE,
): TripSearchResult {
  const matches = filterTrips(trips, completedIds, search, currentMonth);
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(search.page, pageCount);
  return {
    trips: matches.slice((page - 1) * pageSize, page * pageSize),
    totalMatches: matches.length,
    page,
    pageCount,
  };
}

/** Query string for a search, omitting defaults (so URLs stay short and shareable). */
export function tripSearchQuery(search: Partial<TripSearch>): string {
  const params = new URLSearchParams();
  if (search.q) params.set("q", search.q);
  if (search.region) params.set("region", search.region);
  if (search.state) params.set("state", search.state);
  if (search.month) params.set("month", search.month);
  if (search.length) params.set("length", search.length);
  for (const theme of search.theme ?? []) params.append("theme", theme);
  if (search.status && search.status !== "all") params.set("status", search.status);
  if (search.page && search.page > 1) params.set("page", String(search.page));
  return params.toString();
}

/** Builds a /trips URL for the given search, omitting defaults. */
export function tripSearchHref(search: Partial<TripSearch>): string {
  const query = tripSearchQuery(search);
  return query ? `/trips?${query}` : "/trips";
}

/** How many recent Surprise me picks are remembered (keeps the URL short). */
export const MAX_SEEN = 50;

/**
 * The `seen` param of a Surprise me chain: comma-separated trip IDs already
 * suggested, oldest first. Invalid or repeated IDs are dropped.
 */
export function parseSeen(value: unknown): string[] {
  const text = firstValue(value);
  if (typeof text !== "string") return [];
  const ids = text.split(",").filter((id) => TripIdSchema.safeParse(id).success);
  return [...new Set(ids)].slice(-MAX_SEEN);
}

export type ActiveFilter = { key: string; label: string; removeHref: string };

/** The filters in effect, as removable chips ("Good in October ×", "Wildlife & birds ×"). Resets paging. */
export function activeFilters(search: TripSearch, currentMonth: number): ActiveFilter[] {
  const base: TripSearch = { ...search, page: 1 };
  const chips: ActiveFilter[] = [];
  const without = (patch: Partial<TripSearch>) => tripSearchHref({ ...base, ...patch });

  if (search.q) chips.push({ key: "q", label: `“${search.q}”`, removeHref: without({ q: "" }) });
  if (search.region) chips.push({ key: "region", label: search.region, removeHref: without({ region: "" }) });
  if (search.state) chips.push({ key: "state", label: search.state, removeHref: without({ state: "" }) });
  const month = searchMonth(search, currentMonth);
  if (month !== null) {
    const name = MONTH_NAMES[month - 1]!;
    chips.push({
      key: "month",
      label: search.month === "now" ? `Good now (${name})` : `Good in ${name}`,
      removeHref: without({ month: "" }),
    });
  }
  if (search.length) {
    const label = LENGTHS.find((l) => l.id === search.length)!.label;
    chips.push({ key: "length", label, removeHref: without({ length: "" }) });
  }
  for (const theme of search.theme) {
    const label = THEMES.find((t) => t.id === theme)!.label;
    chips.push({
      key: `theme-${theme}`,
      label,
      removeHref: without({ theme: search.theme.filter((t) => t !== theme) }),
    });
  }
  if (search.status !== "all") {
    const label = search.status === "completed" ? "Done" : "Not done yet";
    chips.push({ key: "status", label, removeHref: without({ status: "all" }) });
  }
  return chips;
}
