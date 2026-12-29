import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { TripCard } from "@/features/trips/components/trip-card";
import { TripFilters } from "@/features/trips/components/trip-filters";
import { getAllTrips, getRegions } from "@/features/trips/services/catalog";
import { parseTripSearch, searchTrips, tripSearchHref, type TripSearch } from "@/features/trips/utils/trip-search";
import { PageHeader, PageShell } from "@/shared/components/layout/page-shell";
import { buttonClasses } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { getCurrentUser } from "@/server/auth/session";
import { progressService } from "@/server/services/progress-service";

export const metadata: Metadata = {
  title: "All trips",
  description: "Browse 407 short trips across every state and union territory of India.",
};

export default function TripsPage({ searchParams }: PageProps<"/trips">) {
  return (
    <PageShell>
      <PageHeader
        title="All trips"
        description="Every circuit in the catalogue, from Himalayan hill towns to island hops. Filter by region, or search for a place or interest."
      />
      <Suspense fallback={<TripResultsSkeleton />}>
        <TripResults searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function TripResults({ searchParams }: { searchParams: PageProps<"/trips">["searchParams"] }) {
  const search = parseTripSearch(await searchParams);
  const regions = getRegions();
  const user = await getCurrentUser();
  // Ignore an unknown region (and, when signed out, the status filter) rather than showing an empty page.
  const effectiveSearch: TripSearch = {
    ...search,
    region: regions.includes(search.region) ? search.region : "",
    status: user ? search.status : "all",
  };

  const completedIds = new Set(user ? (await progressService.getSnapshot(user.id)).completedTripIds : []);
  const result = searchTrips(getAllTrips(), completedIds, effectiveSearch);

  return (
    <div className="flex flex-col gap-6">
      <TripFilters search={effectiveSearch} regions={regions} showStatus={user !== null} />

      <p className="text-sm text-muted-foreground" role="status">
        {result.totalMatches === 0
          ? "No trips found"
          : `Showing ${result.trips.length} of ${result.totalMatches} trip${result.totalMatches === 1 ? "" : "s"}`}
      </p>

      {result.totalMatches === 0 ? (
        <div className="rounded-card border border-dashed border-border p-8 text-center">
          <p className="font-medium">No trips match these filters.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {effectiveSearch.status === "completed"
              ? "You haven't marked any matching trips as done yet."
              : "Try a broader search, or a different region."}
          </p>
          <Link href="/trips" className={buttonClasses({ variant: "secondary", className: "mt-4" })}>
            Show all trips
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {result.trips.map((trip) => (
            <li key={trip.id}>
              <TripCard trip={trip} completed={completedIds.has(trip.id)} />
            </li>
          ))}
        </ul>
      )}

      {result.pageCount > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between gap-4">
          <PageLink search={effectiveSearch} page={result.page - 1} disabled={result.page <= 1}>
            Previous
          </PageLink>
          <span className="text-sm text-muted-foreground">
            Page {result.page} of {result.pageCount}
          </span>
          <PageLink search={effectiveSearch} page={result.page + 1} disabled={result.page >= result.pageCount}>
            Next
          </PageLink>
        </nav>
      ) : null}
    </div>
  );
}

function PageLink({
  search,
  page,
  disabled,
  children,
}: {
  search: TripSearch;
  page: number;
  disabled: boolean;
  children: string;
}) {
  if (disabled) {
    return (
      <span aria-disabled className={buttonClasses({ variant: "secondary", className: "opacity-50" })}>
        {children}
      </span>
    );
  }
  return (
    <Link href={tripSearchHref({ ...search, page })} className={buttonClasses({ variant: "secondary" })}>
      {children}
    </Link>
  );
}

function TripResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading trips" className="flex flex-col gap-6">
      <Skeleton className="h-40 w-full rounded-card md:h-28 lg:h-24" />
      <Skeleton className="h-5 w-48" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-44 rounded-card" />
        ))}
      </div>
    </div>
  );
}
