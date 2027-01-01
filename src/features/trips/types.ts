import type { Trip } from "@/features/trips/schemas/trip";

/** The trip fields client components need (keeps the client payload small). */
export type TripSummary = Pick<
  Trip,
  "id" | "region" | "state" | "name" | "places" | "duration" | "bestMonths" | "experience" | "color"
>;

export function toTripSummary(trip: Trip): TripSummary {
  const { id, region, state, name, places, duration, bestMonths, experience, color } = trip;
  return { id, region, state, name, places, duration, bestMonths, experience, color };
}
