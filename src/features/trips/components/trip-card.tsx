import { CheckCircle2, Clock, ListOrdered } from "lucide-react";
import Link from "next/link";

import type { Trip } from "@/features/trips/schemas/trip";
import { Badge } from "@/shared/components/ui/badge";

type TripCardProps = {
  trip: Trip;
  completed: boolean;
  /** 1-based position in the user's travel plan, or null if it isn't planned. */
  planPosition?: number | null;
};

export function TripCard({ trip, completed, planPosition = null }: TripCardProps) {
  return (
    <Link
      href={`/trips/${trip.id}`}
      className="flex h-full flex-col gap-3 rounded-card border border-border bg-surface p-4 shadow-card transition-colors hover:border-primary"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <span
            aria-hidden
            className="size-3 rounded-sm border border-foreground/20"
            style={{ backgroundColor: trip.color }}
          />
          {trip.id} · {trip.state}
        </span>
        <span className="flex shrink-0 flex-wrap justify-end gap-1">
          {planPosition !== null ? (
            <Badge tone="primary">
              <ListOrdered className="size-3.5" aria-hidden />
              {planPosition === 1 ? "Next in plan" : `In plan · #${planPosition}`}
            </Badge>
          ) : null}
          {completed ? (
            <Badge tone="success">
              <CheckCircle2 className="size-3.5" aria-hidden /> Done
            </Badge>
          ) : null}
        </span>
      </div>
      <h2 className="leading-snug font-semibold">{trip.name}</h2>
      <p className="line-clamp-2 text-sm text-muted-foreground">{trip.experience}</p>
      <p className="mt-auto flex items-center gap-1.5 text-sm">
        <Clock className="size-4 text-muted-foreground" aria-hidden />
        {trip.duration}
        <span className="text-muted-foreground">· {trip.bestMonths}</span>
      </p>
    </Link>
  );
}
