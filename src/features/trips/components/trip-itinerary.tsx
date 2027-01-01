import { Route } from "lucide-react";

import type { ItineraryDay } from "@/features/trips/schemas/trip";
import { Badge } from "@/shared/components/ui/badge";
import { Card } from "@/shared/components/ui/card";

/** The suggested day-by-day plan: each day's stops in visiting order, as a vertical timeline. */
export function TripItinerary({ days }: { days: readonly ItineraryDay[] }) {
  return (
    <Card>
      <h2 className="flex items-center gap-2 font-semibold">
        <Route className="size-5 text-primary" aria-hidden /> Day-by-day plan
      </h2>
      <ol className="mt-4 flex flex-col gap-6">
        {days.map((day) => (
          <li key={day.day}>
            <h3 className="flex flex-wrap items-center gap-2 font-semibold">
              Day {day.day}
              {day.optional ? <Badge>Optional</Badge> : null}
            </h3>
            <ol className="mt-3 flex flex-col" aria-label={`Day ${day.day} stops, in order`}>
              {day.stops.map((stop, i) => (
                <li key={`${i}-${stop}`} className="relative flex gap-3 pb-3 last:pb-0">
                  {/* Timeline dot and the line joining it to the next stop. */}
                  <span aria-hidden className="relative flex w-4 shrink-0 justify-center">
                    <span className="mt-1.5 size-2.5 rounded-full bg-primary" />
                    {i < day.stops.length - 1 ? (
                      <span className="absolute top-4 bottom-[-0.375rem] w-px bg-border" />
                    ) : null}
                  </span>
                  <span className="min-w-0 text-sm">{stop}</span>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </Card>
  );
}
