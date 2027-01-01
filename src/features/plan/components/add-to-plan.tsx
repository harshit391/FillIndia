"use client";

import { ListPlus, ListStart } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useTravelPlan } from "@/features/plan/hooks/use-travel-plan";
import type { TravelPlan } from "@/features/plan/schemas/plan";
import { addAsNext, addToEnd, placeAt, removeFromPlan } from "@/features/plan/utils/plan-order";
import { Button, ButtonLink } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/cn";

type AddToPlanProps = {
  tripId: string;
  userId: string;
  /** The plan as the server read it. Without it (prerendered pages) it is fetched in the browser. */
  initialPlan?: TravelPlan;
};

/** Adds this trip to the signed-in user's travel plan (as the next trip or at the end), or moves or removes it. */
export function AddToPlan({ tripId, userId, initialPlan }: AddToPlanProps) {
  const router = useRouter();
  const plan = useTravelPlan({ userId, initial: initialPlan });
  const tripIds = plan.tripIds ?? [];
  const index = tripIds.indexOf(tripId);
  const inPlan = index !== -1;

  const add = (where: "next" | "end") => {
    const previous = tripIds;
    const added = plan.update((current) => (where === "next" ? addAsNext(current, tripId) : addToEnd(current, tripId)));
    if (!added) return;
    toast.success(where === "next" ? `${tripId} is your next trip` : `Added ${tripId} to your travel plan`, {
      id: `plan-${tripId}`,
      action: { label: "View plan", onClick: () => router.push("/plan") },
      cancel: { label: "Undo", onClick: () => plan.update(() => [...previous]) },
    });
  };

  const remove = () => {
    plan.update((current) => removeFromPlan(current, tripId));
    toast(`Removed ${tripId} from your travel plan`, {
      id: `plan-${tripId}`,
      action: { label: "Undo", onClick: () => plan.update((current) => placeAt(current, tripId, index)) },
    });
  };

  // The plan buttons are optional extras: if the plan can't load, leave them out.
  if (plan.isError) return null;
  if (!plan.isReady) {
    return (
      <div role="status" aria-label="Loading your travel plan">
        <Skeleton className="h-14 w-full rounded-card" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-card border px-4 py-3 md:flex-row md:items-center md:justify-between",
        inPlan ? "border-primary bg-primary-soft" : "border-border bg-surface",
      )}
    >
      <p className="text-sm font-medium" aria-live="polite">
        {!inPlan
          ? "Want to go? Add it to your travel plan."
          : index === 0
            ? "Next up in your travel plan."
            : `Number ${index + 1} of ${tripIds.length} in your travel plan.`}
      </p>
      <div className="flex flex-col gap-2 md:flex-row">
        {!inPlan ? (
          <>
            <Button onClick={() => add("next")}>
              <ListStart className="size-4" aria-hidden /> Add as next trip
            </Button>
            <Button variant="secondary" onClick={() => add("end")}>
              <ListPlus className="size-4" aria-hidden /> Add to end of plan
            </Button>
          </>
        ) : (
          <>
            {index > 0 ? (
              <Button variant="secondary" onClick={() => add("next")}>
                <ListStart className="size-4" aria-hidden /> Make it next
              </Button>
            ) : null}
            <Button variant="ghost" onClick={remove}>
              Remove from plan
            </Button>
            <ButtonLink href="/plan" variant="ghost">
              View plan
            </ButtonLink>
          </>
        )}
      </div>
    </div>
  );
}
