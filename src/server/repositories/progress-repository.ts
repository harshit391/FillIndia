import "server-only";

import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import { TripIdSchema } from "@/features/trips/schemas/trip";

/** A completed trip as stored. Absent from the store means "not completed". */
export type CompletionRecord = { completedAt: string };

export type ProgressData = {
  completed: ReadonlyMap<string, CompletionRecord>;
  updatedAt: string | null;
};

/**
 * Persistence boundary for trip progress. The app ships with a JSON-file
 * implementation; a database-backed one (e.g. Prisma + PostgreSQL with a
 * `(userId, tripId)` unique key) can replace it without touching callers.
 */
export interface ProgressRepository {
  read(): Promise<ProgressData>;
  /** Marks a trip completed (idempotent: keeps the original completion time). */
  markCompleted(tripId: string, at: Date): Promise<CompletionRecord>;
  /** Clears a trip's completion (idempotent). */
  clearCompleted(tripId: string): Promise<void>;
}

const StoreSchema = z.object({
  version: z.literal(1),
  updatedAt: z.iso.datetime(),
  completed: z.record(TripIdSchema, z.object({ completedAt: z.iso.datetime() })),
});

type Store = z.infer<typeof StoreSchema>;

export class ProgressStoreCorruptError extends Error {
  constructor(file: string, cause: unknown) {
    super(`Progress store at ${file} is unreadable; refusing to overwrite it`, { cause });
    this.name = "ProgressStoreCorruptError";
  }
}

const RETRYABLE_FS_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

/**
 * Stores progress in a single JSON file.
 *
 * - Writes are serialised through an in-process queue, so concurrent requests
 *   never lose updates (read-modify-write happens one at a time).
 * - Each write goes to a temp file that is then renamed over the original, so
 *   a crash mid-write cannot leave a half-written file.
 * - A file that exists but fails validation is never overwritten; the error
 *   surfaces so the data can be recovered by hand.
 *
 * This is suitable for a single server instance. Multiple instances would need
 * a real database.
 */
export class JsonFileProgressRepository implements ProgressRepository {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {}

  async read(): Promise<ProgressData> {
    const store = await this.load();
    return {
      completed: new Map(Object.entries(store?.completed ?? {})),
      updatedAt: store?.updatedAt ?? null,
    };
  }

  markCompleted(tripId: string, at: Date): Promise<CompletionRecord> {
    return this.mutate((store) => {
      const existing = store.completed[tripId];
      if (existing) return { changed: false, result: existing };
      const record = { completedAt: at.toISOString() };
      store.completed[tripId] = record;
      return { changed: true, result: record };
    }, at);
  }

  clearCompleted(tripId: string): Promise<void> {
    return this.mutate((store) => {
      if (!(tripId in store.completed)) return { changed: false, result: undefined };
      delete store.completed[tripId];
      return { changed: true, result: undefined };
    }, new Date());
  }

  private mutate<T>(change: (store: Store) => { changed: boolean; result: T }, at: Date): Promise<T> {
    const run = async () => {
      const store = (await this.load()) ?? { version: 1 as const, updatedAt: at.toISOString(), completed: {} };
      const { changed, result } = change(store);
      if (changed) {
        store.updatedAt = at.toISOString();
        await this.save(store);
      }
      return result;
    };
    const next = this.queue.then(run, run);
    // Keep the queue alive even if this write fails.
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async load(): Promise<Store | null> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    try {
      return StoreSchema.parse(JSON.parse(text));
    } catch (error) {
      throw new ProgressStoreCorruptError(this.file, error);
    }
  }

  private async save(store: Store): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await writeFile(tmp, `${JSON.stringify(store, null, 2)}\n`, "utf8");
    try {
      await renameWithRetry(tmp, this.file);
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  }
}

/** On Windows a rename can briefly fail while another handle has the file open. */
async function renameWithRetry(from: string, to: string, attempts = 5): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (attempt >= attempts || !RETRYABLE_FS_CODES.has(code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt));
    }
  }
}
