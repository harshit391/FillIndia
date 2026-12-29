import Link from "next/link";

import { RegionProgressGrid } from "@/features/progress/components/region-progress-grid";
import { computeProgressStats } from "@/features/progress/utils/progress-stats";
import type { PublicView } from "@/features/sharing/schemas/sharing";
import { IndiaMapSvg } from "@/features/trip-map/components/india-map-svg";
import { getAllTrips, getTripById } from "@/features/trips/services/catalog";
import { ButtonLink } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";

// Trips are Indian; show completion dates in Indian time, unambiguously.
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

function groupTripsByState(trips: NonNullable<PublicView["trips"]>) {
  const groups = new Map<string, { id: string; name: string; completedAt: string }[]>();
  for (const { id, completedAt } of trips) {
    const trip = getTripById(id);
    if (!trip) continue;
    const list = groups.get(trip.state) ?? [];
    list.push({ id, name: trip.name, completedAt });
    groups.set(trip.state, list);
  }
  return [...groups];
}

/** Someone's shared map, as seen by anyone with the link. Server-rendered; shows only PublicView fields. */
export function PublicMapView({ view }: { view: PublicView }) {
  const stats = computeProgressStats(getAllTrips(), new Set(view.completedTripIds));
  const firstName = view.displayName.split(/\s+/)[0] ?? view.displayName;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center gap-4">
        {view.picture ? (
          // Google profile photos; next/image would need their domain allow-listed for no real gain.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={view.picture} alt="" referrerPolicy="no-referrer" className="size-16 rounded-full md:size-20" />
        ) : null}
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-bold md:text-4xl">{view.displayName}&apos;s India map</h1>
          {view.handle ? <p className="mt-1 text-muted-foreground">@{view.handle}</p> : null}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <IndiaMapSvg
          filledIds={view.completedTripIds}
          label={`Map of India with ${stats.completed} of ${stats.total} trips completed by ${view.displayName}`}
          className="mx-auto block h-auto w-full max-w-xl rounded-card border border-border"
        />
        <div className="flex flex-col gap-6">
          <RegionProgressGrid stats={stats} showEmptyHint={false} narrow />
          <Card className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-muted-foreground">Exploring India too? Track your own trips on FillIndia.</p>
            <ButtonLink href="/map">Make your own map</ButtonLink>
          </Card>
        </div>
      </div>

      {view.trips ? (
        <section aria-labelledby="trips-heading" className="flex flex-col gap-4">
          <h2 id="trips-heading" className="text-xl font-semibold md:text-2xl">
            {view.trips.length === 0 ? `${firstName} hasn't ticked off any trips yet` : `Trips ${firstName} has done`}
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {groupTripsByState(view.trips).map(([state, trips]) => (
              <Card key={state} className="md:p-4">
                <h3 className="font-semibold">{state}</h3>
                <ul className="mt-2 flex flex-col gap-2">
                  {trips.map((trip) => (
                    <li key={trip.id} className="text-sm">
                      <Link href={`/trips/${trip.id}`} className="hover:underline">
                        <span className="font-semibold">{trip.id}</span> {trip.name}
                      </Link>
                      <span className="block text-muted-foreground">
                        Done {dateFormat.format(new Date(trip.completedAt))}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
