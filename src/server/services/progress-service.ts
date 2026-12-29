import "server-only";

import path from "node:path";

import { env } from "@/env";
import type { ProgressSnapshot, TripProgress } from "@/features/progress/schemas/progress";
import { getAllTrips, tripExists } from "@/features/trips/services/catalog";
import { logger } from "@/server/lib/logger";
import { JsonFileProgressRepository, type ProgressRepository } from "@/server/repositories/progress-repository";

export class TripNotFoundError extends Error {
  constructor(readonly tripId: string) {
    super(`Trip ${tripId} does not exist`);
    this.name = "TripNotFoundError";
  }
}

// One repository per process. Stored on globalThis so dev hot-reloads share
// the same write queue instead of creating competing ones.
const globalForProgress = globalThis as unknown as { progressRepository?: ProgressRepository };

function defaultRepository(): ProgressRepository {
  globalForProgress.progressRepository ??= new JsonFileProgressRepository(
    // A runtime data file, not a source file: keep it out of build-time file tracing.
    path.resolve(/* turbopackIgnore: true */ process.cwd(), env.PROGRESS_FILE_PATH),
  );
  return globalForProgress.progressRepository;
}

export function createProgressService(repository: ProgressRepository = defaultRepository()) {
  return {
    /** Completed trip IDs in catalogue order. IDs no longer in the catalogue are dropped. */
    async getSnapshot(): Promise<ProgressSnapshot> {
      const { completed, updatedAt } = await repository.read();
      return {
        completedTripIds: getAllTrips()
          .filter((trip) => completed.has(trip.id))
          .map((trip) => trip.id),
        updatedAt,
      };
    },

    async getTripProgress(tripId: string): Promise<TripProgress> {
      if (!tripExists(tripId)) throw new TripNotFoundError(tripId);
      const { completed } = await repository.read();
      const record = completed.get(tripId);
      return { tripId, completed: Boolean(record), completedAt: record?.completedAt ?? null };
    },

    async setTripCompletion(tripId: string, completed: boolean): Promise<TripProgress> {
      if (!tripExists(tripId)) throw new TripNotFoundError(tripId);

      if (!completed) {
        await repository.clearCompleted(tripId);
        logger.info("progress.trip_cleared", { tripId });
        return { tripId, completed: false, completedAt: null };
      }

      const record = await repository.markCompleted(tripId, new Date());
      logger.info("progress.trip_completed", { tripId });
      return { tripId, completed: true, completedAt: record.completedAt };
    },
  };
}

export type ProgressService = ReturnType<typeof createProgressService>;

export const progressService = createProgressService();
