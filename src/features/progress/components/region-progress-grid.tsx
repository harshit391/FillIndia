import Link from "next/link";

import { ProgressSummary } from "@/features/progress/components/progress-summary";
import { formatRatio, type ProgressStats } from "@/features/progress/utils/progress-stats";
import { Card } from "@/shared/components/ui/card";
import { ProgressBar } from "@/shared/components/ui/progress-bar";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/cn";

/** Overall and per-region progress cards. */
export function RegionProgressGrid({
  stats,
  showEmptyHint = true,
  narrow = false,
}: {
  stats: ProgressStats;
  /** The "open the map and tick trips" nudge; off when showing someone else's map. */
  showEmptyHint?: boolean;
  /** Use at most two columns, for when the grid sits in half the page width. */
  narrow?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <ProgressSummary completed={stats.completed} total={stats.total} />
        {showEmptyHint && stats.completed === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No trips ticked off yet.{" "}
            <Link href="/map" className="font-medium text-primary hover:underline">
              Open the map
            </Link>{" "}
            and mark the trips you have already done.
          </p>
        ) : null}
      </Card>

      <ul className={cn("grid grid-cols-1 gap-4 md:grid-cols-2", !narrow && "xl:grid-cols-4")}>
        {stats.byRegion.map((region) => (
          <li key={region.name}>
            <Link href={`/trips?region=${encodeURIComponent(region.name)}`} className="block h-full rounded-card">
              <Card className="h-full transition-colors hover:border-primary">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{region.name}</h3>
                  <span className="text-sm text-muted-foreground">{formatRatio(region.ratio)}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {region.completed} of {region.total} trips
                </p>
                <ProgressBar value={region.ratio} label={`${region.name} trips completed`} className="mt-3" />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RegionProgressGridSkeleton() {
  return (
    <div role="status" aria-label="Loading progress" className="flex flex-col gap-4">
      <Skeleton className="h-24 w-full rounded-card" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-card" />
        ))}
      </div>
    </div>
  );
}
