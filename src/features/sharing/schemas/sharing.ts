import { z } from "zod";

import { TripIdSchema } from "@/features/trips/schemas/trip";

/** Paths under the site root that a handle could be confused with. */
const RESERVED_HANDLES = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "fillindia",
  "help",
  "login",
  "logout",
  "map",
  "me",
  "privacy",
  "root",
  "settings",
  "share",
  "sign_in",
  "signin",
  "support",
  "system",
  "terms",
  "trips",
]);

export const HandleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, "Use 3–20 letters, numbers or underscores")
  .refine((handle) => !RESERVED_HANDLES.has(handle), "That username is reserved");

export const PublicNameSchema = z.string().trim().min(1, "Enter a name").max(60, "Keep it under 60 characters");

/** What the owner sees and edits on /settings/sharing. */
export const SharingSettingsSchema = z.object({
  handle: z.string().nullable(),
  profilePublic: z.boolean(),
  shareToken: z.string().nullable(),
  publicName: z.string().nullable(),
  showPhoto: z.boolean(),
  showTrips: z.boolean(),
});

/** Body of `PUT /api/me/sharing`. Every field is optional; only sent fields change. */
export const UpdateSharingSchema = z
  .strictObject({
    handle: HandleSchema.nullable(),
    profilePublic: z.boolean(),
    publicName: PublicNameSchema.nullable(),
    showPhoto: z.boolean(),
    showTrips: z.boolean(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, "Nothing to update");

/** What anyone can see on a shared map. Deliberately has no email, user ID or Google ID. */
export const PublicViewSchema = z.object({
  displayName: z.string(),
  picture: z.string().nullable(),
  handle: z.string().nullable(),
  completedTripIds: z.array(TripIdSchema),
  /** Present only when the owner shows their trip list. */
  trips: z.array(z.object({ id: TripIdSchema, completedAt: z.string() })).nullable(),
});

export const ShareImageFormatSchema = z.enum(["story", "post", "square"]);

export const SHARE_IMAGE_SIZES = {
  story: { width: 1080, height: 1920, label: "Instagram Story" },
  post: { width: 1080, height: 1350, label: "Instagram post" },
  square: { width: 1080, height: 1080, label: "Square post" },
} as const;

export type SharingSettings = z.infer<typeof SharingSettingsSchema>;
export type UpdateSharingInput = z.infer<typeof UpdateSharingSchema>;
export type PublicView = z.infer<typeof PublicViewSchema>;
export type ShareImageFormat = z.infer<typeof ShareImageFormatSchema>;
