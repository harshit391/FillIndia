import { z } from "zod";

import { TripIdSchema } from "@/features/trips/schemas/trip";

/** Body of `PUT /api/progress/:tripId`. */
export const UpdateTripProgressSchema = z.strictObject({
  completed: z.boolean(),
});

export const TripProgressSchema = z.object({
  tripId: TripIdSchema,
  completed: z.boolean(),
  completedAt: z.iso.datetime().nullable(),
});

/** Response of `GET /api/progress`. */
export const ProgressSnapshotSchema = z.object({
  completedTripIds: z.array(TripIdSchema),
  updatedAt: z.iso.datetime().nullable(),
});

export const ApiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

export type UpdateTripProgressInput = z.infer<typeof UpdateTripProgressSchema>;
export type TripProgress = z.infer<typeof TripProgressSchema>;
export type ProgressSnapshot = z.infer<typeof ProgressSnapshotSchema>;
