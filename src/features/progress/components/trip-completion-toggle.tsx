"use client";

import { useTripProgress } from "@/features/progress/hooks/use-progress";
import type { ProgressSnapshot } from "@/features/progress/schemas/progress";
import { cn } from "@/shared/lib/cn";

type TripCompletionToggleProps = { tripId: string; userId: string; initialProgress: ProgressSnapshot };

/** Completion checkbox for a signed-in user (the page shows a sign-in prompt otherwise). */
export function TripCompletionToggle({ tripId, userId, initialProgress }: TripCompletionToggleProps) {
  const { completedIds, setCompletion } = useTripProgress({ userId, initial: initialProgress });
  // Always defined here because initialProgress seeds the query.
  const completed = completedIds?.has(tripId) ?? false;

  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-card border px-4 py-3 transition-colors md:flex-row md:items-center md:justify-between",
        completed ? "border-success bg-success-soft" : "border-border bg-surface",
      )}
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
        <input
          type="checkbox"
          checked={completed}
          onChange={(event) => setCompletion(tripId, event.target.checked)}
          className="size-5 accent-primary"
        />
        Trip completed
      </label>
      <p className={cn("text-sm", completed ? "text-success" : "text-muted-foreground")} aria-live="polite">
        {completed ? "Done! It's filled in on your map." : "Tick it once you've done this trip."}
      </p>
    </div>
  );
}
