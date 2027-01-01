/**
 * Pure edits of a travel plan (trip IDs, first to visit first). Each returns a
 * new list and leaves the input unchanged. A trip is never in the plan twice:
 * adding one that is already there moves it.
 */

/** Puts the trip at `index` (clamped to the list), moving it if it is already in the plan. */
export function placeAt(plan: readonly string[], tripId: string, index: number): string[] {
  const rest = plan.filter((id) => id !== tripId);
  const to = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, to), tripId, ...rest.slice(to)];
}

/** Puts the trip first: the next one to do. */
export const addAsNext = (plan: readonly string[], tripId: string) => placeAt(plan, tripId, 0);

export const addToEnd = (plan: readonly string[], tripId: string) => placeAt(plan, tripId, plan.length);

export const removeFromPlan = (plan: readonly string[], tripId: string) => plan.filter((id) => id !== tripId);
