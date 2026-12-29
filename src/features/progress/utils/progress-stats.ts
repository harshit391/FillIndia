type CountableTrip = { id: string; region: string; state: string };

export type ProgressCount = {
  total: number;
  completed: number;
  /** Fraction between 0 and 1. */
  ratio: number;
};

export type GroupProgress = ProgressCount & { name: string };

export type ProgressStats = ProgressCount & {
  byRegion: GroupProgress[];
  byState: GroupProgress[];
};

function toCount(total: number, completed: number): ProgressCount {
  return { total, completed, ratio: total === 0 ? 0 : completed / total };
}

function groupBy(
  trips: readonly CountableTrip[],
  completedIds: ReadonlySet<string>,
  key: "region" | "state",
): GroupProgress[] {
  const groups = new Map<string, { total: number; completed: number }>();
  for (const trip of trips) {
    const group = groups.get(trip[key]) ?? { total: 0, completed: 0 };
    group.total++;
    if (completedIds.has(trip.id)) group.completed++;
    groups.set(trip[key], group);
  }
  return [...groups].map(([name, { total, completed }]) => ({ name, ...toCount(total, completed) }));
}

/**
 * Completion totals overall, per region and per state. Groups keep the order
 * in which they first appear in `trips`. IDs in `completedIds` that are not in
 * `trips` are ignored.
 */
export function computeProgressStats(
  trips: readonly CountableTrip[],
  completedIds: ReadonlySet<string>,
): ProgressStats {
  const completed = trips.reduce((n, trip) => n + (completedIds.has(trip.id) ? 1 : 0), 0);
  return {
    ...toCount(trips.length, completed),
    byRegion: groupBy(trips, completedIds, "region"),
    byState: groupBy(trips, completedIds, "state"),
  };
}

const percentFormat = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 1 });

export function formatRatio(ratio: number): string {
  return percentFormat.format(ratio);
}
