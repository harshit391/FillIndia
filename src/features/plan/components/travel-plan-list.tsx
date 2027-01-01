"use client";

import { ArrowDown, ArrowUp, CircleCheck, Dices, ListStart, Trash } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { toast } from "sonner";

import { useTripProgress } from "@/features/progress/hooks/use-progress";
import type { ProgressSnapshot } from "@/features/progress/schemas/progress";
import { useTravelPlan } from "@/features/plan/hooks/use-travel-plan";
import type { TravelPlan } from "@/features/plan/schemas/plan";
import { placeAt, removeFromPlan } from "@/features/plan/utils/plan-order";
import type { TripSummary } from "@/features/trips/types";
import { Badge } from "@/shared/components/ui/badge";
import { Button, ButtonLink } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/cn";

type TravelPlanListProps = {
  userId: string;
  initialPlan: TravelPlan;
  initialProgress: ProgressSnapshot;
  /** The planned trips' details (any trip that might appear in the list). */
  trips: readonly TripSummary[];
};

/**
 * The signed-in user's travel plan in visiting order. Each trip can move up
 * or down, jump to first ("next"), or be removed (with Undo). Buttons rather
 * than drag and drop, so it works the same with touch, mouse and keyboard.
 */
export function TravelPlanList({ userId, initialPlan, initialProgress, trips }: TravelPlanListProps) {
  const plan = useTravelPlan({ userId, initial: initialPlan });
  const { completedIds } = useTripProgress({ userId, initial: initialProgress });
  const tripsById = useMemo(() => new Map(trips.map((trip) => [trip.id, trip])), [trips]);
  // Always defined here because the initial values seed both queries.
  const tripIds = plan.tripIds ?? [];
  const doneIds = tripIds.filter((id) => completedIds?.has(id));

  const move = (tripId: string, to: number) => plan.update((current) => placeAt(current, tripId, to));

  const remove = (tripId: string, index: number) => {
    plan.update((current) => removeFromPlan(current, tripId));
    toast(`Removed ${tripId} from your travel plan`, {
      id: `plan-${tripId}`,
      action: { label: "Undo", onClick: () => move(tripId, index) },
    });
  };

  const removeDone = () => {
    const previous = tripIds;
    plan.update((current) => current.filter((id) => !completedIds?.has(id)));
    toast(`Removed ${doneIds.length} done trip${doneIds.length === 1 ? "" : "s"}`, {
      id: "plan-remove-done",
      action: { label: "Undo", onClick: () => plan.update(() => [...previous]) },
    });
  };

  if (tripIds.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-card border border-dashed border-border p-8 text-center">
        <div>
          <p className="font-medium">Your travel plan is empty.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Open any trip and press <span className="font-medium">Add as next trip</span> or{" "}
            <span className="font-medium">Add to end of plan</span>. Not sure where to go? Let us pick one.
          </p>
        </div>
        <div className="flex flex-col gap-2 md:flex-row">
          <SurpriseMeButton />
          <ButtonLink href="/trips" variant="secondary">
            Browse all trips
          </ButtonLink>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="text-sm text-muted-foreground" role="status">
          {tripIds.length} trip{tripIds.length === 1 ? "" : "s"} planned
          {doneIds.length > 0 ? `, ${doneIds.length} already done` : ""}
        </p>
        <div className="flex flex-col gap-2 md:flex-row">
          {doneIds.length > 0 ? (
            <Button variant="secondary" onClick={removeDone}>
              <CircleCheck className="size-4" aria-hidden /> Remove done trips
            </Button>
          ) : null}
          <SurpriseMeButton />
        </div>
      </div>

      <ol className="flex flex-col gap-3" aria-label="Travel plan, in visiting order">
        {tripIds.map((tripId, index) => {
          const trip = tripsById.get(tripId);
          const done = completedIds?.has(tripId) ?? false;
          const label = trip ? `${tripId} ${trip.name}` : tripId;
          const first = index === 0;
          const last = index === tripIds.length - 1;
          return (
            <li
              key={tripId}
              className={cn(
                "flex flex-col gap-3 rounded-card border bg-surface p-4 md:flex-row md:items-center",
                first ? "border-primary" : "border-border",
              )}
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  aria-hidden
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                    first ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded-sm border border-foreground/20"
                      style={{ backgroundColor: trip?.color }}
                    />
                    {tripId}
                    {trip ? ` · ${trip.state}` : null}
                    {first ? <Badge className="bg-primary-soft text-primary">Next up</Badge> : null}
                    {done ? <Badge tone="success">Done</Badge> : null}
                  </p>
                  <Link href={`/trips/${tripId}`} className="mt-0.5 block font-semibold hover:underline">
                    {trip?.name ?? "Open this trip"}
                  </Link>
                  {trip ? (
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {trip.duration} · Best: {trip.bestMonths}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-1 self-end md:self-center">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Make ${label} the next trip`}
                  title="Make it next"
                  disabled={first}
                  onClick={() => move(tripId, 0)}
                >
                  <ListStart className="size-5" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${label} up`}
                  title="Move up"
                  disabled={first}
                  onClick={() => move(tripId, index - 1)}
                >
                  <ArrowUp className="size-5" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${label} down`}
                  title="Move down"
                  disabled={last}
                  onClick={() => move(tripId, index + 1)}
                >
                  <ArrowDown className="size-5" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${label} from the plan`}
                  title="Remove"
                  onClick={() => remove(tripId, index)}
                >
                  <Trash className="size-5" aria-hidden />
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A plain GET form so every click picks again (and it works before JavaScript loads). */
function SurpriseMeButton() {
  return (
    <form action="/trips/random" method="get" className="contents">
      <input type="hidden" name="status" value="remaining" />
      <Button type="submit" variant="accent">
        <Dices className="size-4" aria-hidden /> Surprise me
      </Button>
    </form>
  );
}
