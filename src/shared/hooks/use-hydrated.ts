"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * False on the server and during hydration, true afterwards (React re-renders
 * once when it flips).
 *
 * Use it to keep the first client render identical to the server HTML when a
 * value can change before a component hydrates. For example, TanStack Query
 * may already hold a fetched result when a slow part of the page hydrates, and
 * rendering it then causes a hydration mismatch (React error #418).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
