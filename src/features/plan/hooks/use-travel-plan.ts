"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { sessionKeys } from "@/features/auth/hooks/use-session";
import { MAX_PLAN_TRIPS, type TravelPlan } from "@/features/plan/schemas/plan";
import { fetchPlan, savePlan } from "@/features/plan/services/plan-api";
import { ApiClientError } from "@/shared/lib/api-client";

export const planKeys = {
  /** Keyed by user, so one account's cached plan can never show for another. */
  forUser: (userId: string | null) => ["plan", userId] as const,
  update: ["plan", "update"] as const,
};

const EMPTY: readonly string[] = [];

/**
 * The signed-in user's travel plan (trip IDs, first to visit first) and a way
 * to change it. Nothing is fetched while `userId` is null (signed out).
 *
 * Every change saves the whole list. It shows at once (the cache is updated
 * before the request), saves run one at a time in the order they were made,
 * and a failed save reloads the plan from the server and explains why.
 */
export function useTravelPlan({ userId, initial }: { userId: string | null; initial?: TravelPlan }) {
  const queryClient = useQueryClient();
  const queryKey = planKeys.forUser(userId);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchPlan(signal),
    initialData: initial,
    enabled: userId !== null,
  });

  const mutation = useMutation({
    mutationKey: planKeys.update,
    // Same scope: saves queue up, so an older list can never overwrite a newer one.
    scope: { id: "travel-plan" },
    mutationFn: (tripIds: readonly string[]) => savePlan(tripIds),
    onError: (error) => {
      toast.error("Couldn't save your travel plan", { description: error.message });
      if (error instanceof ApiClientError && error.status === 401) {
        void queryClient.invalidateQueries({ queryKey: sessionKeys.current });
      }
    },
    onSettled: () => {
      // Once the last queued save is done, make sure the list matches the server.
      if (queryClient.isMutating({ mutationKey: planKeys.update }) === 1) {
        return queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  /** Applies `edit` to the latest list (so quick successive clicks build on each other) and saves it. */
  const update = (edit: (plan: readonly string[]) => string[]): boolean => {
    const current = queryClient.getQueryData<TravelPlan>(queryKey)?.tripIds ?? EMPTY;
    const next = edit(current);
    if (next.length > MAX_PLAN_TRIPS) {
      toast.error(`Your plan is full (${MAX_PLAN_TRIPS} trips)`, { description: "Remove a trip to add another." });
      return false;
    }
    void queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<TravelPlan>(queryKey, { tripIds: next });
    mutation.mutate(next);
    return true;
  };

  return {
    /** Undefined until the plan has loaded. */
    tripIds: query.data?.tripIds,
    isReady: query.data !== undefined,
    isError: query.isError && query.data === undefined,
    error: query.error,
    isFetching: query.isFetching,
    refetch: query.refetch,
    isSaving: mutation.isPending,
    update,
  };
}
