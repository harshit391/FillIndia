import { z } from "zod";

import { TripIdSchema } from "@/features/trips/schemas/trip";

/** Also enforced by the database (see the travel_plan migration). */
export const MAX_PLAN_TRIPS = 100;

/** Response of `GET /api/plan` and `PUT /api/plan`: trip IDs, first to visit first. */
export const TravelPlanSchema = z.object({
  tripIds: z.array(TripIdSchema),
});

/** Body of `PUT /api/plan`: the whole list in its new order. */
export const UpdateTravelPlanSchema = z.strictObject({
  tripIds: z
    .array(TripIdSchema)
    .max(MAX_PLAN_TRIPS, `A plan can have at most ${MAX_PLAN_TRIPS} trips`)
    .refine((ids) => new Set(ids).size === ids.length, "A trip can only be in the plan once"),
});

export type TravelPlan = z.infer<typeof TravelPlanSchema>;
