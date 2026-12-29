import { TripIdSchema } from "@/features/trips/schemas/trip";

const SCOPE = '[data-map="interactive"] .trip-zone';

/**
 * Builds the CSS that fills completed zones and outlines the selected one on
 * the interactive map. IDs are validated before they reach the stylesheet, so
 * an unexpected value can never inject CSS.
 */
export function zoneStateCss(completedIds: Iterable<string>, selectedId: string | null): string {
  const selector = (id: string) => `${SCOPE}[data-trip-id="${id}"]`;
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
