import "server-only";

import path from "node:path";

import { env } from "@/env";
import type { SessionUser } from "@/features/auth/schemas/auth";
import type { ProgressSnapshot, TripProgress } from "@/features/progress/schemas/progress";
import { getAllTrips, tripExists } from "@/features/trips/services/catalog";
import { devPlaceholderSub } from "@/server/auth/dev-placeholder";
import { createSupabaseServerClient } from "@/server/integrations/supabase/client";
import { logger } from "@/server/lib/logger";
import { JsonFileStore } from "@/server/repositories/json-file-store";
import type { GoogleProfile, ProgressRepository, UserRepository } from "@/server/repositories/progress-repository";
import { SupabaseProgressRepository } from "@/server/repositories/supabase-progress-repository";
import { SupabaseUserRepository } from "@/server/repositories/supabase-user-repository";

export class TripNotFoundError extends Error {
  constructor(readonly tripId: string) {
    super(`Trip ${tripId} does not exist`);
    this.name = "TripNotFoundError";
  }
}

export type Repositories = { progress: ProgressRepository; users: UserRepository };

// One set of repositories per process. Stored on globalThis so dev hot-reloads
// reuse it (for the file store, that means one shared write queue).
const globalForStores = globalThis as unknown as { fillIndiaRepositories?: Repositories };

function createConfiguredRepositories(): Repositories {
  if (env.PROGRESS_STORE === "supabase") {
    // env.ts guarantees both values are present in Supabase mode.
    const client = createSupabaseServerClient(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!);
    return { progress: new SupabaseProgressRepository(client), users: new SupabaseUserRepository(client) };
  }
  const store = new JsonFileStore(
    // A runtime data file, not a source file: keep it out of build-time file tracing.
    path.resolve(/* turbopackIgnore: true */ process.cwd(), env.PROGRESS_FILE_PATH),
  );
  return { progress: store, users: store };
}

export function defaultRepositories(): Repositories {
  globalForStores.fillIndiaRepositories ??= createConfiguredRepositories();
  return globalForStores.fillIndiaRepositories;
}

/** Progress rules. Every operation is for one signed-in user; there is no cross-user access. */
export function createProgressService(repositories: () => Repositories = defaultRepositories) {
  const progress = () => repositories().progress;
  return {
    /** The user's completed trip IDs in catalogue order. IDs no longer in the catalogue are dropped. */
    async getSnapshot(userId: string): Promise<ProgressSnapshot> {
      const { completed, updatedAt } = await progress().read(userId);
      return {
        completedTripIds: getAllTrips()
          .filter((trip) => completed.has(trip.id))
          .map((trip) => trip.id),
        updatedAt,
      };
    },

    async getTripProgress(userId: string, tripId: string): Promise<TripProgress> {
      if (!tripExists(tripId)) throw new TripNotFoundError(tripId);
      const record = (await progress().read(userId)).completed.get(tripId);
      return { tripId, completed: Boolean(record), completedAt: record?.completedAt ?? null };
    },

    async setTripCompletion(userId: string, tripId: string, completed: boolean): Promise<TripProgress> {
      if (!tripExists(tripId)) throw new TripNotFoundError(tripId);

      if (!completed) {
        await progress().clearCompleted(userId, tripId);
        logger.info("progress.trip_cleared", { userId, tripId });
        return { tripId, completed: false, completedAt: null };
      }

      const record = await progress().markCompleted(userId, tripId, new Date());
      logger.info("progress.trip_completed", { userId, tripId });
      return { tripId, completed: true, completedAt: record.completedAt };
    },
  };
}

/** Sign-in rules. */
export function createAuthService(repositories: () => Repositories = defaultRepositories) {
  return {
    /**
     * Creates or refreshes the account for a verified Google profile. The very
     * first account also adopts any progress saved before sign-in existed.
     */
    async signInWithGoogle(profile: GoogleProfile): Promise<SessionUser> {
      const { users, progress } = repositories();
      // Claim the placeholder account that local-dev auto sign-in may have created for this email,
      // so progress saved while testing stays with the real account.
      const existing = await users.findByEmail(profile.email);
      if (existing?.googleSub === devPlaceholderSub(profile.email)) {
        await users.setGoogleSub(existing.id, profile.sub);
        logger.info("auth.claimed_dev_placeholder", { userId: existing.id });
      }
      const { user, created } = await users.upsertGoogleUser(profile, new Date());
      if (created && (await users.count()) === 1) {
        const adopted = await progress.adoptOwnerless(user.id);
        if (adopted > 0) logger.info("auth.adopted_ownerless_progress", { userId: user.id, trips: adopted });
      }
      logger.info(created ? "auth.user_created" : "auth.user_signed_in", { userId: user.id });
      return user;
    },
  };
}

export const progressService = createProgressService();
export const authService = createAuthService();
