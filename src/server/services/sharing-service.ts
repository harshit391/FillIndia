import "server-only";

import { randomBytes } from "node:crypto";

import type { PublicView, SharingSettings, UpdateSharingInput } from "@/features/sharing/schemas/sharing";
import { getAllTrips } from "@/features/trips/services/catalog";
import { logger } from "@/server/lib/logger";
import type { SharingRecord } from "@/server/repositories/progress-repository";
import { defaultRepositories, type Repositories } from "@/server/services/progress-service";

/** The session is valid but its account no longer exists (e.g. it was deleted). Treat as signed out. */
export class UnknownUserError extends Error {
  constructor() {
    super("This account no longer exists");
    this.name = "UnknownUserError";
  }
}

export class SharingNotReadyError extends Error {
  constructor() {
    super("Choose a username before making your profile public");
    this.name = "SharingNotReadyError";
  }
}

const toSettings = ({
  handle,
  profilePublic,
  shareToken,
  publicName,
  showPhoto,
  showTrips,
}: SharingRecord): SharingSettings => ({
  handle,
  profilePublic,
  shareToken,
  publicName,
  showPhoto,
  showTrips,
});

/** 256 random bits, URL-safe. Unguessable, so a private link is only found by people given it. */
export const newShareToken = () => randomBytes(32).toString("base64url");

export function createSharingService(repositories: () => Repositories = defaultRepositories) {
  /** The public DTO. The only place shared data is assembled: no email, user ID or Google ID. */
  async function buildPublicView(record: SharingRecord): Promise<PublicView> {
    const { completed } = await repositories().progress.read(record.userId);
    const trips = getAllTrips().filter((trip) => completed.has(trip.id));
    return {
      displayName: record.publicName ?? record.name,
      picture: record.showPhoto ? record.picture : null,
      handle: record.profilePublic ? record.handle : null,
      completedTripIds: trips.map((trip) => trip.id),
      trips: record.showTrips
        ? trips.map((trip) => ({ id: trip.id, completedAt: completed.get(trip.id)!.completedAt }))
        : null,
    };
  }

  return {
    async getSettings(userId: string): Promise<SharingSettings> {
      const record = await repositories().users.getSharing(userId);
      if (!record) throw new UnknownUserError();
      return toSettings(record);
    },

    /** Applies a validated patch. A profile can only be public once it has a handle. */
    async updateSettings(userId: string, patch: UpdateSharingInput): Promise<SharingSettings> {
      const { users } = repositories();
      const current = await users.getSharing(userId);
      if (!current) throw new UnknownUserError();
      // Removing the handle also takes the profile offline.
      const effective = patch.handle === null ? { ...patch, profilePublic: false } : patch;
      const handle = effective.handle === undefined ? current.handle : effective.handle;
      const profilePublic = effective.profilePublic ?? current.profilePublic;
      if (profilePublic && !handle) throw new SharingNotReadyError();
      const record = await users.updateSharing(userId, effective);
      logger.info("sharing.updated", { userId, fields: Object.keys(effective) });
      return toSettings(record);
    },

    /** Creates the private link, or replaces it (the old link stops working immediately). */
    async rotateLink(userId: string): Promise<SharingSettings> {
      const record = await repositories().users.setShareToken(userId, newShareToken());
      logger.info("sharing.link_rotated", { userId });
      return toSettings(record);
    },

    async disableLink(userId: string): Promise<SharingSettings> {
      const record = await repositories().users.setShareToken(userId, null);
      logger.info("sharing.link_disabled", { userId });
      return toSettings(record);
    },

    /** A public profile by handle, or null if it doesn't exist or isn't public. */
    async getPublicViewByHandle(handle: string): Promise<PublicView | null> {
      const record = await repositories().users.findByHandle(handle.toLowerCase());
      return record?.profilePublic ? buildPublicView(record) : null;
    },

    /** A map shared by private link, or null if the link is unknown or was revoked. */
    async getPublicViewByToken(token: string): Promise<PublicView | null> {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
      const record = await repositories().users.findByShareToken(token);
      return record ? buildPublicView(record) : null;
    },

    /** The owner's own map, for their share images and settings preview. */
    async getOwnView(userId: string): Promise<PublicView> {
      const record = await repositories().users.getSharing(userId);
      if (!record) throw new UnknownUserError();
      return buildPublicView({ ...record, profilePublic: true });
    },
  };
}

export const sharingService = createSharingService();
