import "server-only";

import type { SharingSettings } from "@/features/sharing/schemas/sharing";

/**
 * Persistence boundaries. Implementations: Supabase (deployments) and a local
 * JSON file (development), selected by `PROGRESS_STORE` in progress-service.
 */

/** A completed trip as stored. Absent means "not completed". */
export type CompletionRecord = { completedAt: string };

export type ProgressData = {
  completed: ReadonlyMap<string, CompletionRecord>;
  updatedAt: string | null;
};

/** Per-user trip progress. Every method is scoped to one user. */
export interface ProgressRepository {
  read(userId: string): Promise<ProgressData>;
  /** Marks a trip completed (idempotent: keeps the original completion time). */
  markCompleted(userId: string, tripId: string, at: Date): Promise<CompletionRecord>;
  /** Clears a trip's completion (idempotent). */
  clearCompleted(userId: string, tripId: string): Promise<void>;
  /**
   * Moves completions saved before sign-in existed (no owner) to this user.
   * Idempotent; returns how many were moved.
   */
  adoptOwnerless(userId: string): Promise<number>;
}

/** Identity as verified by Google. `sub` is Google's stable account ID. */
export type GoogleProfile = { sub: string; email: string; name: string; picture: string | null };

export type AppUser = { id: string; email: string; name: string; picture: string | null };

/** A user's sharing settings plus the profile fields a shared map may show. */
export type SharingRecord = SharingSettings & { userId: string; name: string; picture: string | null };

export type SharingPatch = Partial<
  Pick<SharingSettings, "handle" | "profilePublic" | "publicName" | "showPhoto" | "showTrips">
>;

export interface UserRepository {
  /** Creates the user on first sign-in, or refreshes their profile. */
  upsertGoogleUser(profile: GoogleProfile, at: Date): Promise<{ user: AppUser; created: boolean }>;
  count(): Promise<number>;

  getSharing(userId: string): Promise<SharingRecord | null>;
  /** Throws HandleTakenError if another user already has the handle. */
  updateSharing(userId: string, patch: SharingPatch): Promise<SharingRecord>;
  /** Sets (or with null, removes) the private share link token. */
  setShareToken(userId: string, token: string | null): Promise<SharingRecord>;
  findByHandle(handle: string): Promise<SharingRecord | null>;
  findByShareToken(token: string): Promise<SharingRecord | null>;

  /** The oldest account with this email (emails aren't unique; Google `sub` is). */
  findByEmail(email: string): Promise<(AppUser & { googleSub: string }) | null>;
  /** Links an account to a different Google identity (used to claim a local-dev placeholder account). */
  setGoogleSub(userId: string, googleSub: string): Promise<void>;

  /** The user's travel plan (trip IDs, first to visit first), or null if there is no such user. */
  getPlan(userId: string): Promise<string[] | null>;
  /** Replaces the travel plan; returns null if there is no such user. */
  setPlan(userId: string, tripIds: readonly string[]): Promise<string[] | null>;
}

export class HandleTakenError extends Error {
  constructor(readonly handle: string) {
    super(`Handle ${handle} is taken`);
    this.name = "HandleTakenError";
  }
}

/** The store could not be reached or returned something unexpected. Safe to retry. */
export class ProgressStoreUnavailableError extends Error {
  constructor(operation: string, cause: unknown) {
    super(`Progress store failed during ${operation}`, { cause });
    this.name = "ProgressStoreUnavailableError";
  }
}

export class ProgressStoreCorruptError extends Error {
  constructor(file: string, cause: unknown) {
    super(`Progress store at ${file} is unreadable; refusing to overwrite it`, { cause });
    this.name = "ProgressStoreCorruptError";
  }
}
