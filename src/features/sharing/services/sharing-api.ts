import {
  SharingSettingsSchema,
  type SharingSettings,
  type UpdateSharingInput,
} from "@/features/sharing/schemas/sharing";
import { apiRequest, jsonBody } from "@/shared/lib/api-client";

/** Browser-side client for the sharing API. */

export const updateSharing = (patch: UpdateSharingInput): Promise<SharingSettings> =>
  apiRequest("/api/me/sharing", SharingSettingsSchema, jsonBody("PUT", patch));

export const rotateShareLink = (): Promise<SharingSettings> =>
  apiRequest("/api/me/sharing/link", SharingSettingsSchema, jsonBody("POST"));

export const disableShareLink = (): Promise<SharingSettings> =>
  apiRequest("/api/me/sharing/link", SharingSettingsSchema, jsonBody("DELETE"));

export const shareImageUrl = (format: string, version: number, download = false) =>
  `/api/me/share-image?format=${format}&v=${version}${download ? "&download=1" : ""}`;
