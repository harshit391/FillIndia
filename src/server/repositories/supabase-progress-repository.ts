import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { TripIdSchema } from "@/features/trips/schemas/trip";
import {
  ProgressStoreUnavailableError,
  type CompletionRecord,
  type ProgressData,
  type ProgressRepository,
} from "@/server/repositories/progress-repository";

const TABLE = "user_trip_completions";
/** Single-owner table from before sign-in existed; its rows go to the first account. */
const LEGACY_TABLE = "trip_completions";
/** PostgREST / Postgres codes for "table does not exist". */
const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);

// Postgres returns offsets and microseconds ("…08.368123+00:00"); normalise to
// the plain UTC ISO strings the rest of the app uses.
const TimestampSchema = z.iso.datetime({ offset: true }).transform((value) => new Date(value).toISOString());

const RowsSchema = z.array(z.object({ trip_id: TripIdSchema, completed_at: TimestampSchema }));

type QueryResult = { data: unknown; error: { code?: string; message: string } | null };

/** Returns validated rows, or throws without leaking query details to callers. */
function rowsOrThrow(operation: string, { data, error }: QueryResult) {
  if (error) throw new ProgressStoreUnavailableError(operation, error);
  const parsed = RowsSchema.safeParse(data ?? []);
  if (!parsed.success) throw new ProgressStoreUnavailableError(operation, parsed.error);
  return parsed.data;
}

/**
 * Per-user progress in `user_trip_completions` (see supabase/migrations).
 * Every query is filtered by `user_id`, and each operation is a single
 * idempotent statement, so retries and concurrent instances are safe.
 */
export class SupabaseProgressRepository implements ProgressRepository {
  constructor(private readonly client: SupabaseClient) {}

  async read(userId: string): Promise<ProgressData> {
    // 407 rows per user at most, well under PostgREST's default 1000-row limit.
    const rows = rowsOrThrow(
      "read",
      await this.client.from(TABLE).select("trip_id, completed_at").eq("user_id", userId),
    );
    const completed = new Map<string, CompletionRecord>(
      rows.map((row) => [row.trip_id, { completedAt: row.completed_at }]),
    );
    // No history of un-ticking is kept, so "updated" means the latest completion.
    const updatedAt = rows.reduce<string | null>(
      (latest, row) => (latest === null || row.completed_at > latest ? row.completed_at : latest),
      null,
    );
    return { completed, updatedAt };
  }

  async markCompleted(userId: string, tripId: string, at: Date): Promise<CompletionRecord> {
    // Insert, or do nothing if already completed (keeps the first completion time).
    const inserted = rowsOrThrow(
      "mark_completed",
      await this.client
        .from(TABLE)
        .upsert(
          { user_id: userId, trip_id: tripId, completed_at: at.toISOString() },
          { onConflict: "user_id,trip_id", ignoreDuplicates: true },
        )
        .select("trip_id, completed_at"),
    );
    if (inserted[0]) return { completedAt: inserted[0].completed_at };

    const existing = rowsOrThrow(
      "mark_completed_lookup",
      await this.client.from(TABLE).select("trip_id, completed_at").eq("user_id", userId).eq("trip_id", tripId),
    );
    if (!existing[0]) throw new ProgressStoreUnavailableError("mark_completed_lookup", "row missing after upsert");
    return { completedAt: existing[0].completed_at };
  }

  async clearCompleted(userId: string, tripId: string): Promise<void> {
    const { error } = await this.client.from(TABLE).delete().eq("user_id", userId).eq("trip_id", tripId);
    if (error) throw new ProgressStoreUnavailableError("clear_completed", error);
  }

  async adoptOwnerless(userId: string): Promise<number> {
    const legacy = await this.client.from(LEGACY_TABLE).select("trip_id, completed_at");
    if (legacy.error && MISSING_TABLE_CODES.has(legacy.error.code ?? "")) return 0;
    const rows = rowsOrThrow("adopt_read", legacy);
    if (rows.length === 0) return 0;

    // Copy first (ignoring trips the user already has), then remove the originals.
    // If this is interrupted, running it again finishes the job.
    const copy = await this.client.from(TABLE).upsert(
      rows.map((row) => ({ user_id: userId, trip_id: row.trip_id, completed_at: row.completed_at })),
      { onConflict: "user_id,trip_id", ignoreDuplicates: true },
    );
    if (copy.error) throw new ProgressStoreUnavailableError("adopt_copy", copy.error);

    const remove = await this.client
      .from(LEGACY_TABLE)
      .delete()
      .in(
        "trip_id",
        rows.map((row) => row.trip_id),
      );
    if (remove.error) throw new ProgressStoreUnavailableError("adopt_remove", remove.error);
    return rows.length;
  }
}
