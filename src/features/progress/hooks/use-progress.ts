"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { sessionKeys } from "@/features/auth/hooks/use-session";
import type { ProgressSnapshot } from "@/features/progress/schemas/progress";
import { fetchProgress, ProgressApiError, updateTripProgress } from "@/features/progress/services/progress-api";

export const progressKeys = {
  /** Keyed by user, so one account's cached progress can never show for another. */
  forUser: (userId: string | null) => ["progress", userId] as const,
  update: ["progress", "update"] as const,
};

const toCompletedSet = (snapshot: ProgressSnapshot): ReadonlySet<string> => new Set(snapshot.completedTripIds);

function withTrip(
  snapshot: ProgressSnapshot | undefined,
  tripId: string,
  completed: boolean,
): ProgressSnapshot | undefined {
  if (!snapshot) return snapshot;
  const ids = snapshot.completedTripIds.filter((id) => id !== tripId);
  return { ...snapshot, completedTripIds: completed ? [...ids, tripId] : ids };
}

type PendingChange = { completed: boolean; version: number };
/** A progress change in flight (other components on the page read these with `useMutationState`). */
export type ProgressChange = { tripId: string; completed: boolean; version: number };

/**
 * The signed-in user's completed trips plus a way to change them. Nothing is
 * fetched while `userId` is null (signed out).
 *
 * Pass `initial` when the server already read progress (no loading state).
 * Without it the data is fetched from the API, which lets heavy pages such as
 * the map stay fully prerendered.
 *
 * Changes show immediately: pending changes are kept in React state and laid
 * over the server data in the same event, so a controlled checkbox never
 * flickers back. (Query cache updates reach components a task later.) When a
 * request fails, only that trip reverts and a toast explains why.
 */
export function useTripProgress({ userId, initial }: { userId: string | null; initial?: ProgressSnapshot }) {
  const queryClient = useQueryClient();
  const queryKey = progressKeys.forUser(userId);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchProgress(signal),
    initialData: initial,
    select: toCompletedSet,
    enabled: userId !== null,
  });

  const [pending, setPending] = useState<ReadonlyMap<string, PendingChange>>(() => new Map());
  const versionRef = useRef(0);

  const mutation = useMutation({
    mutationKey: progressKeys.update,
    mutationFn: ({ tripId, completed }: ProgressChange) => updateTripProgress(tripId, completed),
    onSuccess: (result) => {
      queryClient.setQueryData<ProgressSnapshot>(queryKey, (old) => withTrip(old, result.tripId, result.completed));
    },
    onError: (error, { tripId }) => {
      toast.error(`Couldn't update ${tripId}`, { description: error.message });
      // Signed out elsewhere or the session expired: refresh who is signed in.
      if (error instanceof ProgressApiError && error.status === 401) {
        void queryClient.invalidateQueries({ queryKey: sessionKeys.current });
      }
    },
    onSettled: (_result, _error, { tripId, version }) => {
      // Drop the pending change unless a newer click on the same trip replaced it.
      setPending((current) => {
        if (current.get(tripId)?.version !== version) return current;
        const next = new Map(current);
        next.delete(tripId);
        return next;
      });
      // Refetch once the last of several quick changes has finished.
      if (queryClient.isMutating({ mutationKey: progressKeys.update }) === 1) {
        return queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  const completedIds = useMemo(() => {
    if (!query.data || pending.size === 0) return query.data;
    const ids = new Set(query.data);
    for (const [tripId, change] of pending) {
      if (change.completed) ids.add(tripId);
      else ids.delete(tripId);
    }
    return ids as ReadonlySet<string>;
  }, [query.data, pending]);

  const setCompletion = (tripId: string, completed: boolean) => {
    const version = ++versionRef.current;
    setPending((current) => new Map(current).set(tripId, { completed, version }));
    mutation.mutate({ tripId, completed, version });
  };

  return {
    /** Undefined until progress has loaded. */
    completedIds,
    /** True once progress has loaded (stays true if a later background refetch fails). */
    isReady: query.data !== undefined,
    /** Progress could not be loaded at all. */
    isError: query.isError && query.data === undefined,
    error: query.error,
    isFetching: query.isFetching,
    refetch: query.refetch,
    setCompletion,
  };
}
