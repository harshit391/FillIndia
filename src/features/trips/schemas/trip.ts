import { z } from "zod";

/** Trip IDs look like `KA-02`: a 2–3 letter state code and a two-digit number. */
export const TripIdSchema = z.string().regex(/^[A-Z]{2,3}-\d{2}$/, "Invalid trip id");

export const TripSchema = z.object({
  id: TripIdSchema,
  region: z.string().min(1),
  state: z.string().min(1),
  isUnionTerritory: z.boolean(),
  name: z.string().min(1),
  places: z.array(z.string().min(1)).min(1),
  placesCount: z.number().int().positive(),
  duration: z.string().min(1),
  bestSeason: z.string().nullable(),
  experience: z.string(),
  color: z.string().regex(/^#[0-9A-F]{6}$/),
  colorName: z.string(),
});

export const CatalogSchema = z.object({
  generatedFrom: z.string(),
  trips: z.array(TripSchema).min(1),
});

export type TripId = z.infer<typeof TripIdSchema>;
export type Trip = z.infer<typeof TripSchema>;
