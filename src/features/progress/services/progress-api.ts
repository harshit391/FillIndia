import {
  ProgressSnapshotSchema,
  TripProgressSchema,
  type ProgressSnapshot,
  type TripProgress,
} from "@/features/progress/schemas/progress";
import { apiRequest, jsonBody } from "@/shared/lib/api-client";

/** Browser-side client for the progress API. Components use the hooks, not this module directly. */

export { ApiClientError as ProgressApiError } from "@/shared/lib/api-client";

export function fetchProgress(signal?: AbortSignal): Promise<ProgressSnapshot> {
  return apiRequest("/api/progress", ProgressSnapshotSchema, { signal });
}

export function updateTripProgress(tripId: string, completed: boolean): Promise<TripProgress> {
  return apiRequest(`/api/progress/${encodeURIComponent(tripId)}`, TripProgressSchema, jsonBody("PUT", { completed }));
}
