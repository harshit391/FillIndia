import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";

import { TripCard } from "@/features/trips/components/trip-card";
import { ActiveFilterBar, TripFilters } from "@/features/trips/components/trip-filters";
import { getAllTrips, getRegions, getStates } from "@/features/trips/services/catalog";
import { activeFilters, TRIPS_PAGE_SIZE, tripSearchHref, type TripSearch } from "@/features/trips/utils/trip-search";
import { PageHeader, PageShell } from "@/shared/components/layout/page-shell";
import { buttonClasses } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { getCurrentUser } from "@/server/auth/session";
import { logger } from "@/server/lib/logger";
import { planService } from "@/server/services/plan-service";
import { resolveTripSearch } from "@/server/services/trip-search-service";

export const metadata: Metadata = {
  title: "All trips",
  description: "Browse 407 short trips across every state and union territory of India.",
};

export default function TripsPage({ searchParams }: PageProps<"/trips">) {
  return (
    <PageShell>
      <PageHeader
        title="All trips"
        description="Every circuit in the catalogue, from Himalayan hill towns to island hops. Filter by when you're going, how long you have and what you love, or let us surprise you."
      />
      <Suspense fallback={<TripResultsSkeleton />}>
        <TripResults searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function TripResults({ searchParams }: { searchParams: PageProps<"/trips">["searchParams"] }) {
  const params = await searchParams;
  const user = await getCurrentUser();
  // "This month" depends on today's date: request-time work.
  await io();
  const {
    search: effectiveSearch,
    completedIds,
    currentMonth,
    matches,
  } = await resolveTripSearch(params, user, new Date());

  const pageCount = Math.max(1, Math.ceil(matches.length / TRIPS_PAGE_SIZE));
  const page = Math.min(effectiveSearch.page, pageCount);
  const result = {
    trips: matches.slice((page - 1) * TRIPS_PAGE_SIZE, page * TRIPS_PAGE_SIZE),
    totalMatches: matches.length,
    page,
    pageCount,
  };
  const planPositions = new Map((user ? await readPlan(user.id) : []).map((id, i) => [id, i + 1]));
  const filters = activeFilters(effectiveSearch, currentMonth);
  const states = effectiveSearch.region
    ? getStates().filter((state) => getAllTrips().some((t) => t.state === state && t.region === effectiveSearch.region))
    : getStates();

  return (
    <div className="flex flex-col gap-6">
      <TripFilters
        search={effectiveSearch}
        regions={getRegions()}
        states={states}
        currentMonth={currentMonth}
        showStatus={user !== null}
      />

      {params.surprise === "none" ? (
        <p role="alert" className="rounded-card border border-accent bg-surface px-4 py-3 text-sm">
          <span className="font-semibold">Nothing to surprise you with:</span> no trip matches all of these filters
          {effectiveSearch.status === "remaining" ? " among the trips you haven't done yet" : ""}. Try removing one, for
          example the month or an interest, then press Surprise me again.
        </p>
      ) : null}

      <ActiveFilterBar filters={filters} matchCount={result.totalMatches} />

      {result.totalMatches === 0 ? (
        <div className="rounded-card border border-dashed border-border p-8 text-center">
          <p className="font-medium">No trips match all of these filters.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {effectiveSearch.status === "completed"
              ? "You haven't marked any matching trips as done yet."
              : "Try removing a filter above, for example a month or an interest."}
          </p>
          <Link href="/trips" className={buttonClasses({ variant: "secondary", className: "mt-4" })}>
            Show all trips
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {result.trips.map((trip) => (
            <li key={trip.id}>
              <TripCard
                trip={trip}
                completed={completedIds.has(trip.id)}
                planPosition={planPositions.get(trip.id) ?? null}
              />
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

/** The travel plan, only to tag planned trips: if it can't be read, the list still shows without tags. */
async function readPlan(userId: string): Promise<string[]> {
  try {
    return await planService.getPlan(userId);
  } catch (error) {
    logger.warn("trips_page.plan_unavailable", { userId, error });
    return [];
  }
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
