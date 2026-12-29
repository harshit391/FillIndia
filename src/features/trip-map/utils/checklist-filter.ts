import type { TripSummary } from "@/features/trips/types";

export type StatusFilter = "all" | "remaining" | "completed";

export type StateGroup = {
  state: string;
  trips: TripSummary[];
  /** Totals for the whole state, independent of the current filter. */
  total: number;
  completed: number;
};

function normalise(text: string) {
  // Fold accents and case so "kodaikanal" matches "Kodaikānal".
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Groups trips by state (in catalogue order) and applies the search text and
 * status filter. Groups with no matching trips are omitted.
 */
export function filterChecklist(
  trips: readonly TripSummary[],
  completedIds: ReadonlySet<string>,
  query: string,
  status: StatusFilter,
): StateGroup[] {
  const terms = normalise(query).split(/\s+/).filter(Boolean);
  const groups = new Map<string, StateGroup>();

  for (const trip of trips) {
    const group = groups.get(trip.state) ?? { state: trip.state, trips: [], total: 0, completed: 0 };
    groups.set(trip.state, group);

    const isCompleted = completedIds.has(trip.id);
    group.total++;
    if (isCompleted) group.completed++;

    if (status === "completed" && !isCompleted) continue;
    if (status === "remaining" && isCompleted) continue;
    if (terms.length > 0) {
      const haystack = normalise(`${trip.id} ${trip.state} ${trip.name}`);
      if (!terms.every((term) => haystack.includes(term))) continue;
    }
    group.trips.push(trip);
  }

  return [...groups.values()].filter((group) => group.trips.length > 0);
}
