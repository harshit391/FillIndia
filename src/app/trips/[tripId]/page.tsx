import { CalendarDays, ChevronRight, Clock, Compass, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { AddToPlan } from "@/features/plan/components/add-to-plan";
import { SurpriseBar } from "@/features/trips/components/surprise-bar";
import { TripItinerary } from "@/features/trips/components/trip-itinerary";
import { activeFilters, parseSeen } from "@/features/trips/utils/trip-search";
import { TripCompletionToggle } from "@/features/progress/components/trip-completion-toggle";
import { CompletedZoneStyles } from "@/features/trip-map/components/completed-zone-styles";
import { IndiaMapSvg } from "@/features/trip-map/components/india-map-svg";
import { getTripZone, padBounds, pathBounds, unionBounds } from "@/features/trip-map/services/map-geometry";
import { getAllTrips, getTripById, getTripsInState } from "@/features/trips/services/catalog";
import { PageShell } from "@/shared/components/layout/page-shell";
import { Card } from "@/shared/components/ui/card";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { GoogleSignInButton } from "@/features/auth/components/google-sign-in-button";
import { getCurrentUser } from "@/server/auth/session";
import { logger } from "@/server/lib/logger";
import { ProgressStoreUnavailableError } from "@/server/repositories/progress-repository";
import { planService } from "@/server/services/plan-service";
import { progressService } from "@/server/services/progress-service";
import { UnknownUserError } from "@/server/services/sharing-service";
import { resolveTripSearch } from "@/server/services/trip-search-service";

export function generateStaticParams() {
  return getAllTrips().map((trip) => ({ tripId: trip.id }));
}

export async function generateMetadata({ params }: PageProps<"/trips/[tripId]">): Promise<Metadata> {
  const trip = getTripById((await params).tripId);
  if (!trip) return { title: "Trip not found" };
  return {
    title: `${trip.name} (${trip.id})`,
    description: `${trip.duration} trip in ${trip.state}: ${trip.experience}`,
  };
}

export default async function TripPage({ params, searchParams }: PageProps<"/trips/[tripId]">) {
  const trip = getTripById((await params).tripId);
  if (!trip) notFound();

  const stateTrips = getTripsInState(trip.state);
  const otherTrips = stateTrips.filter((other) => other.id !== trip.id);

  // Crop the map to this trip's state so the zone is easy to see.
  const stateBounds = unionBounds(
    stateTrips.flatMap((stateTrip) => {
      const zone = getTripZone(stateTrip.id);
      return zone ? [pathBounds(zone.d)] : [];
    }),
  );

  return (
    <PageShell>
      <nav aria-label="Breadcrumb" className="mb-4 text-sm">
        <ol className="flex flex-wrap items-center gap-1 text-muted-foreground">
          <li>
            <Link href="/trips" className="hover:text-foreground hover:underline">
              All trips
            </Link>
          </li>
          <li aria-hidden>
            <ChevronRight className="size-4" />
          </li>
          <li>
            <Link href={`/trips?q=${encodeURIComponent(trip.state)}`} className="hover:text-foreground hover:underline">
              {trip.state}
            </Link>
          </li>
          <li aria-hidden>
            <ChevronRight className="size-4" />
          </li>
          <li aria-current="page" className="text-foreground">
            {trip.id}
          </li>
        </ol>
      </nav>

      {/* Only after Surprise me; reads the URL, so it renders per request. */}
      <Suspense fallback={null}>
        <SurpriseSection searchParams={searchParams} />
      </Suspense>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-6">
          <header className="flex items-start gap-3">
            <span
              aria-hidden
              className="mt-2 size-5 shrink-0 rounded-sm border border-foreground/20"
              style={{ backgroundColor: trip.color }}
            />
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">
                {trip.id} · {trip.state}
                {trip.isUnionTerritory ? " (Union Territory)" : ""} · {trip.region}
              </p>
              <h1 className="mt-1 text-2xl leading-tight font-bold md:text-4xl">{trip.name}</h1>
            </div>
          </header>

          <Suspense fallback={<Skeleton className="h-14 w-full rounded-card" />}>
            <CompletionToggle tripId={trip.id} />
          </Suspense>

          <Suspense fallback={<Skeleton className="h-14 w-full rounded-card" />}>
            <PlanActions tripId={trip.id} />
          </Suspense>

          <dl className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Fact icon={<Clock className="size-5" aria-hidden />} term="Duration" value={trip.duration} />
            <Fact
              icon={<CalendarDays className="size-5" aria-hidden />}
              term="Best months to go"
              value={trip.bestMonths}
            />
            <Fact
              icon={<MapPin className="size-5" aria-hidden />}
              term="Places covered"
              value={`About ${trip.placesCount}`}
            />
          </dl>

          <Card>
            <h2 className="flex items-center gap-2 font-semibold">
              <Compass className="size-5 text-primary" aria-hidden /> What to expect
            </h2>
            <p className="mt-2">{trip.experience}</p>
          </Card>

          <TripItinerary days={trip.itinerary} />

          {otherTrips.length > 0 ? (
            <section aria-labelledby="more-heading">
              <h2 id="more-heading" className="text-lg font-semibold">
                More trips in {trip.state}
              </h2>
              <ul className="mt-3 flex flex-col divide-y divide-border rounded-card border border-border bg-surface">
                {otherTrips.map((other) => (
                  <li key={other.id}>
                    <Link
                      href={`/trips/${other.id}`}
                      className="flex min-h-11 items-center gap-3 px-4 py-2.5 hover:bg-muted"
                    >
                      <span
                        aria-hidden
                        className="size-3 shrink-0 rounded-sm border border-foreground/20"
                        style={{ backgroundColor: other.color }}
                      />
                      <span className="min-w-0 text-sm">
                        <span className="font-semibold">{other.id}</span> {other.name}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-20 lg:self-start">
          {/* Static map; the trips you've done are coloured in on the client. */}
          <div data-map="trip">
            <CompletedZoneStyles scope="trip" />
            <IndiaMapSvg
              bounds={padBounds(stateBounds, 0.12, 60)}
              highlightIds={[trip.id]}
              label={`Map of ${trip.state} with trip ${trip.id} highlighted`}
              className="block h-auto max-h-[70vh] w-full rounded-card border border-border"
            />
          </div>
          <p className="text-sm text-muted-foreground">
            This trip has the thick outline; the other coloured zones are trips you&apos;ve done.
          </p>
          <Link href="/map" className="text-sm font-medium text-primary hover:underline">
            Open the full trip map
          </Link>
        </aside>
      </div>
    </PageShell>
  );
}

async function CompletionToggle({ tripId }: { tripId: string }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Card className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:p-4">
        <p className="text-sm text-muted-foreground">Sign in to mark this trip as done on your map.</p>
        <GoogleSignInButton returnTo={`/trips/${tripId}`} />
      </Card>
    );
  }
  const progress = await progressService.getSnapshot(user.id);
  return <TripCompletionToggle tripId={tripId} userId={user.id} initialProgress={progress} />;
}

/** "Picked at random from N trips" with Suggest another, when this page was reached through Surprise me. */
async function SurpriseSection({ searchParams }: { searchParams: PageProps<"/trips/[tripId]">["searchParams"] }) {
  const params = await searchParams;
  if (params.surprise !== "1") return null;
  const user = await getCurrentUser();
  // "This month" depends on today's date: request-time work.
  await io();
  const { search, matches, currentMonth } = await resolveTripSearch(params, user, new Date(), {
    skipCompleted: true,
  });
  const seen = parseSeen(params.seen);
  const seenCount = matches.filter((trip) => seen.includes(trip.id)).length;
  return (
    <SurpriseBar
      search={search}
      filters={activeFilters(search, currentMonth)}
      matchCount={matches.length}
      seen={seen}
      seenCount={seenCount}
    />
  );
}

/**
 * Add to (or move within) the travel plan. Signed-out visitors already see the
 * sign-in prompt above. If the plan can't be read, the trip page still works
 * without these buttons.
 */
async function PlanActions({ tripId }: { tripId: string }) {
  const user = await getCurrentUser();
  if (!user) return null;
  const tripIds = await planService.getPlan(user.id).catch((error) => {
    if (error instanceof UnknownUserError) return null;
    if (error instanceof ProgressStoreUnavailableError) {
      logger.error("trip_page.plan_unavailable", { userId: user.id, error });
      return null;
    }
    throw error;
  });
  if (!tripIds) return null;
  return <AddToPlan tripId={tripId} userId={user.id} initialPlan={{ tripIds }} />;
}

function Fact({ icon, term, value }: { icon: ReactNode; term: string; value: string }) {
  return (
    <Card className="flex items-start gap-3 md:p-4">
      <span className="text-primary">{icon}</span>
      <div className="min-w-0">
        <dt className="text-sm text-muted-foreground">{term}</dt>
        <dd className="font-medium">{value}</dd>
      </div>
    </Card>
  );
}
