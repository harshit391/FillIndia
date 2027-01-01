import { TravelPlanSchema, type TravelPlan } from "@/features/plan/schemas/plan";
import { apiRequest, jsonBody } from "@/shared/lib/api-client";

/** Browser-side client for the travel plan API. Components use `useTravelPlan`, not this module directly. */

export function fetchPlan(signal?: AbortSignal): Promise<TravelPlan> {
  return apiRequest("/api/plan", TravelPlanSchema, { signal });
}

export function savePlan(tripIds: readonly string[]): Promise<TravelPlan> {
  return apiRequest("/api/plan", TravelPlanSchema, jsonBody("PUT", { tripIds }));
}
