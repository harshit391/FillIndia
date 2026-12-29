"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import type { ProgressSnapshot } from "@/features/progress/schemas/progress";
import { fetchProgress, updateTripProgress } from "@/features/progress/services/progress-api";

export const progressKeys = {
  all: ["progress"] as const,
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
type Variables = { tripId: string; completed: boolean; version: number };

/**
 * Completed trips plus a way to change them.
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
export function useTripProgress(initial?: ProgressSnapshot) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: progressKeys.all,
    queryFn: ({ signal }) => fetchProgress(signal),
    initialData: initial,
    select: toCompletedSet,
  });

  const [pending, setPending] = useState<ReadonlyMap<string, PendingChange>>(() => new Map());
  const versionRef = useRef(0);

  const mutation = useMutation({
    mutationKey: progressKeys.update,
    mutationFn: ({ tripId, completed }: Variables) => updateTripProgress(tripId, completed),
    onSuccess: (result) => {
      queryClient.setQueryData<ProgressSnapshot>(progressKeys.all, (old) =>
        withTrip(old, result.tripId, result.completed),
      );
    },
    onError: (error, { tripId }) => {
      toast.error(`Couldn't update ${tripId}`, { description: error.message });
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
        return queryClient.invalidateQueries({ queryKey: progressKeys.all });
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
