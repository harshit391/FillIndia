"use client";

import { useMutationState } from "@tanstack/react-query";
import { useMemo } from "react";

import { useSession } from "@/features/auth/hooks/use-session";
import { progressKeys, useTripProgress, type ProgressChange } from "@/features/progress/hooks/use-progress";
import { zoneStateCss, type MapScope } from "@/features/trip-map/utils/zone-state-css";

/**
 * Fills the signed-in user's completed zones on a static `IndiaMapSvg` wrapped
 * in `[data-map=scope]`. The map itself stays prerendered; progress is fetched
 * in the browser. Changes made elsewhere on the page (such as the trip's
 * completion checkbox) show as soon as they are sent.
 */
export function CompletedZoneStyles({ scope }: { scope: MapScope }) {
  const session = useSession();
  const { completedIds } = useTripProgress({ userId: session.user?.id ?? null });
  const pending = useMutationState({
    filters: { mutationKey: progressKeys.update, status: "pending" },
    select: (mutation) => mutation.state.variables as ProgressChange | undefined,
  });

  const css = useMemo(() => {
    if (!completedIds) return "";
    const ids = new Set(completedIds);
    for (const change of pending) {
      if (!change) continue;
      if (change.completed) ids.add(change.tripId);
      else ids.delete(change.tripId);
    }
    return zoneStateCss(ids, null, scope);
  }, [completedIds, pending, scope]);

  return css ? <style>{css}</style> : null;
}
