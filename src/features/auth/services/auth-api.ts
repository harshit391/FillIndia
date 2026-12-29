import { z } from "zod";

import { SessionResponseSchema, type SessionResponse } from "@/features/auth/schemas/auth";

/** Browser-side client for the auth API. Components use the hooks, not this module. */

export async function fetchSession(signal?: AbortSignal): Promise<SessionResponse> {
  const response = await fetch("/api/auth/session", {
    cache: "no-store",
    signal: signal ?? AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Couldn't check whether you're signed in.");
  const parsed = z.object({ data: SessionResponseSchema }).safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error("The server sent an unexpected response.");
  return parsed.data.data;
}

export async function signOut(): Promise<void> {
  const response = await fetch("/api/auth/logout", { method: "POST", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error("Couldn't sign you out. Please try again.");
}

/** Full-page navigation to start Google sign-in, returning to `returnTo` afterwards. */
export function signInHref(returnTo: string): string {
  return `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}
