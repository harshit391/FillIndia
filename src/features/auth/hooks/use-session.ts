"use client";

import { useMutation, useQuery } from "@tanstack/react-query";

import { fetchSession, signOut } from "@/features/auth/services/auth-api";

export const sessionKeys = { current: ["session"] as const };

/**
 * Who is signed in. The session is an httpOnly cookie, so the browser asks the
 * server; this keeps heavy pages (like the map) fully prerendered.
 */
export function useSession() {
  const query = useQuery({
    queryKey: sessionKeys.current,
    queryFn: ({ signal }) => fetchSession(signal),
    staleTime: 5 * 60_000,
  });
  return {
    user: query.data?.user ?? null,
    signInAvailable: query.data?.signInAvailable ?? true,
    isLoading: query.isPending,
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
