import { z } from "zod";

import {
  ApiErrorSchema,
  ProgressSnapshotSchema,
  TripProgressSchema,
  type ProgressSnapshot,
  type TripProgress,
} from "@/features/progress/schemas/progress";

/** Browser-side client for the progress API. Components use the hooks, not this module directly. */

export class ProgressApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ProgressApiError";
  }
}

const TIMEOUT_MS = 10_000;

async function request<T>(url: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ProgressApiError("Could not reach the server. Check your connection and try again.", 0);
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ApiErrorSchema.safeParse(body);
    throw new ProgressApiError(parsed.success ? parsed.data.error.message : "Unexpected server error", response.status);
  }

  const parsed = z.object({ data: schema }).safeParse(body);
  if (!parsed.success) throw new ProgressApiError("The server sent an unexpected response", response.status);
  return parsed.data.data;
}

export function fetchProgress(signal?: AbortSignal): Promise<ProgressSnapshot> {
  return request("/api/progress", ProgressSnapshotSchema, { signal, cache: "no-store" });
}

export function updateTripProgress(tripId: string, completed: boolean): Promise<TripProgress> {
  return request(`/api/progress/${encodeURIComponent(tripId)}`, TripProgressSchema, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ completed }),
  });
}
