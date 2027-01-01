"use client";

import { Share2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { SignInPrompt } from "@/features/auth/components/sign-in-prompt";
import { useSession } from "@/features/auth/hooks/use-session";
import { ProgressSummary } from "@/features/progress/components/progress-summary";
import { useTripProgress } from "@/features/progress/hooks/use-progress";
import { SelectedTripPanel } from "@/features/trip-map/components/selected-trip-panel";
import { TripChecklist } from "@/features/trip-map/components/trip-checklist";
import { TripMapCanvas, type FocusRequest } from "@/features/trip-map/components/trip-map-canvas";
import type { TripSummary } from "@/features/trips/types";
import { Button, ButtonLink } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";

type TripMapExperienceProps = {
  trips: readonly TripSummary[];
  /** The server-rendered map SVG. */
  map: ReactNode;
};

const NO_TRIPS: ReadonlySet<string> = new Set();

/**
 * Keeps the map and checklist in sync. Both read the same completed-trip set
 * and change it through the same mutation, so they can never disagree.
 *
 * The session and progress are fetched in the browser so this whole page
 * (including the large map SVG) can be prerendered and cached; zones fill in
 * once they arrive. Signed-out visitors can explore but not tick trips.
 */
export function TripMapExperience({ trips, map }: TripMapExperienceProps) {
  const session = useSession();
  const progress = useTripProgress({ userId: session.user?.id ?? null });
  const signedOut = !session.isLoading && !session.user;
  // Editable once the signed-in user's progress has loaded.
  const ready = progress.isReady && session.user !== null;
  const completedIds = progress.completedIds ?? NO_TRIPS;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  const tripsById = useMemo(() => new Map(trips.map((trip) => [trip.id, trip])), [trips]);
  const selectedTrip = selectedId ? (tripsById.get(selectedId) ?? null) : null;
  const hoveredTrip = hoveredId ? tripsById.get(hoveredId) : undefined;

  const toggle = (tripId: string, completed: boolean) => {
    if (ready) progress.setCompletion(tripId, completed);
  };

  // A map click toggles the zone, as the checklist does. Because a stray tap
  // is easy on a phone, it also offers an Undo.
  const handleZoneClick = (tripId: string) => {
    const trip = tripsById.get(tripId);
    if (!trip) return;
    if (!ready) {
      setSelectedId(tripId);
      return;
    }
    const completed = !completedIds.has(tripId);
    setSelectedId(tripId);
    toggle(tripId, completed);
    toast(completed ? `Marked ${tripId} done` : `Unmarked ${tripId}`, {
      id: `zone-${tripId}`,
      description: trip.name,
      action: { label: "Undo", onClick: () => toggle(tripId, !completed) },
    });
  };

  const locate = (tripId: string) => {
    setSelectedId(tripId);
    setFocusRequest({ tripId, nonce: Date.now() });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <SignInPrompt />

        {signedOut ? null : progress.isError ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-card border border-danger bg-danger-soft p-4 text-sm md:flex-row md:items-center md:justify-between"
          >
            <p>
              <span className="font-semibold">Couldn&apos;t load your progress.</span> {progress.error?.message}
            </p>
            <Button variant="secondary" onClick={() => progress.refetch()} disabled={progress.isFetching}>
              {progress.isFetching ? "Retrying…" : "Try again"}
            </Button>
          </div>
        ) : progress.isReady ? (
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:gap-6">
            <div className="min-w-0 flex-1">
              <ProgressSummary completed={completedIds.size} total={trips.length} />
            </div>
            <ButtonLink href="/settings/sharing" variant="secondary">
              <Share2 className="size-4" aria-hidden /> Share my map
            </ButtonLink>
          </div>
        ) : (
          <div role="status" aria-label="Loading your progress" className="flex flex-col gap-2">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-2 w-full" />
          </div>
        )}

        <TripMapCanvas
          completedIds={completedIds}
          selectedId={selectedId}
          onZoneClick={handleZoneClick}
          onZoneHover={setHoveredId}
          focusRequest={focusRequest}
        >
          {map}
        </TripMapCanvas>

        <p className="min-h-6 text-sm text-muted-foreground">
          {hoveredTrip
            ? `${hoveredTrip.id} · ${hoveredTrip.name} (${hoveredTrip.state})`
            : "Pinch or scroll to zoom, drag to move. Hover over a zone to see its trip."}
        </p>

        <SelectedTripPanel
          trip={selectedTrip}
          disabled={!ready}
          completed={selectedTrip ? completedIds.has(selectedTrip.id) : false}
          onToggle={toggle}
          userId={session.user?.id ?? null}
        />
      </div>

      <aside className="min-w-0 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
        <TripChecklist
          trips={trips}
          disabled={!ready}
          completedIds={completedIds}
          selectedId={selectedId}
          onToggle={toggle}
          onLocate={locate}
        />
      </aside>
    </div>
  );
}
