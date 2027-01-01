"use client";

import { useMutation, useQuery } from "@tanstack/react-query";

import { fetchSession, signOut } from "@/features/auth/services/auth-api";
import { useHydrated } from "@/shared/hooks/use-hydrated";

export const sessionKeys = { current: ["session"] as const };

/**
 * Who is signed in. The session is an httpOnly cookie, so the browser asks the
 * server; this keeps heavy pages (like the map) fully prerendered.
 */
export function useSession() {
  // Until this component has hydrated, report "loading" exactly as the server
  // rendered it, even if the query already has an answer (see useHydrated).
  const hydrated = useHydrated();
  const query = useQuery({
    queryKey: sessionKeys.current,
    queryFn: ({ signal }) => fetchSession(signal),
    staleTime: 5 * 60_000,
  });
  const data = hydrated ? query.data : undefined;
  return {
    user: data?.user ?? null,
    signInAvailable: data?.signInAvailable ?? true,
    devAutoSignIn: data?.devAutoSignIn ?? false,
    isLoading: !hydrated || query.isPending,
  };
}

export function useSignOut() {
  return useMutation({
    mutationFn: signOut,
    // Deliberately a full page load rather than router.push: it drops every
    // cached query, so the signed-out user's data cannot linger in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    onSuccess: () => window.location.assign("/"),
  });
}
