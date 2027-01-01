import { TripIdSchema } from "@/features/trips/schemas/trip";

/** Values of `data-map` on the element wrapping a map the client colours in. */
export type MapScope = "interactive" | "trip";

/**
 * Builds the CSS that fills completed zones and outlines the selected one on
 * the map inside `[data-map=scope]`. IDs are validated before they reach the
 * stylesheet, so an unexpected value can never inject CSS.
 */
export function zoneStateCss(
  completedIds: Iterable<string>,
  selectedId: string | null,
  scope: MapScope = "interactive",
): string {
  const selector = (id: string) => `[data-map="${scope}"] .trip-zone[data-trip-id="${id}"]`;
  const isSafe = (id: string) => TripIdSchema.safeParse(id).success;

  const rules: string[] = [];
  const completed = [...completedIds].filter(isSafe);
  if (completed.length > 0) {
    rules.push(`${completed.map(selector).join(",")}{fill:var(--zone-color)}`);
  }
  if (selectedId && isSafe(selectedId)) {
    rules.push(`${selector(selectedId)}{stroke:var(--color-map-selected);stroke-width:2.5}`);
  }
  return rules.join("\n");
}
