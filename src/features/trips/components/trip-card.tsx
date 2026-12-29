import { CheckCircle2, Clock } from "lucide-react";
import Link from "next/link";

import type { Trip } from "@/features/trips/schemas/trip";
import { Badge } from "@/shared/components/ui/badge";

export function TripCard({ trip, completed }: { trip: Trip; completed: boolean }) {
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
        {completed ? (
          <Badge tone="success">
            <CheckCircle2 className="size-3.5" aria-hidden /> Done
          </Badge>
        ) : null}
      </div>
      <h2 className="leading-snug font-semibold">{trip.name}</h2>
      <p className="line-clamp-2 text-sm text-muted-foreground">{trip.experience}</p>
      <p className="mt-auto flex items-center gap-1.5 text-sm">
        <Clock className="size-4 text-muted-foreground" aria-hidden />
        {trip.duration}
        {trip.bestSeason ? <span className="text-muted-foreground">· {trip.bestSeason}</span> : null}
      </p>
    </Link>
  );
}
