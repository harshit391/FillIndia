"use client";

import { ArrowRight, CalendarDays, Clock, MapPin } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AddToPlan } from "@/features/plan/components/add-to-plan";
import type { TripSummary } from "@/features/trips/types";
import { Card } from "@/shared/components/ui/card";

type SelectedTripPanelProps = {
  trip: TripSummary | null;
  completed: boolean;
  disabled: boolean;
  onToggle: (tripId: string, completed: boolean) => void;
  /** The signed-in user, who can add the trip to their travel plan; null when signed out. */
  userId: string | null;
};

export function SelectedTripPanel({ trip, completed, disabled, onToggle, userId }: SelectedTripPanelProps) {
  if (!trip) {
    return (
      <Card className="text-sm text-muted-foreground">
        Click or tap a zone on the map to mark that trip done and see its details. You can also tick trips in the
        checklist.
      </Card>
    );
  }

  return (
    <Card aria-live="polite" className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="mt-1 size-5 shrink-0 rounded-sm border border-foreground/20"
          style={{ backgroundColor: trip.color }}
        />
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {trip.id} · {trip.state}
          </p>
          <h2 className="text-lg leading-snug font-semibold">{trip.name}</h2>
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-3 text-sm md:grid-cols-3">
        <Detail icon={<Clock className="size-4" aria-hidden />} term="Duration" value={trip.duration} />
        <Detail icon={<CalendarDays className="size-4" aria-hidden />} term="Best months" value={trip.bestMonths} />
        <Detail icon={<MapPin className="size-4" aria-hidden />} term="Stops" value={`${trip.places.length} places`} />
      </dl>
      {trip.experience ? <p className="text-sm">{trip.experience}</p> : null}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
          <input
            type="checkbox"
            checked={completed}
            disabled={disabled}
            onChange={(event) => onToggle(trip.id, event.target.checked)}
            className="size-5 accent-primary"
          />
          Trip completed
        </label>
        <Link
          href={`/trips/${trip.id}`}
          className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          View trip details <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>

      {userId ? <AddToPlan tripId={trip.id} userId={userId} /> : null}
    </Card>
  );
}

function Detail({ icon, term, value }: { icon: ReactNode; term: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 text-muted-foreground">{icon}</span>
      <div className="min-w-0">
        <dt className="text-muted-foreground">{term}</dt>
        <dd className="font-medium">{value}</dd>
      </div>
    </div>
  );
}
