import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import {
  ProgressStoreUnavailableError,
  type AppUser,
  type GoogleProfile,
  type UserRepository,
} from "@/server/repositories/progress-repository";

const TABLE = "app_users";
const UNIQUE_VIOLATION = "23505";

const UserRowSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  picture: z.string().nullable(),
});

const toUser = (row: z.infer<typeof UserRowSchema>): AppUser => row;

/** Accounts in `app_users`, keyed by Google's stable `sub`. */
export class SupabaseUserRepository implements UserRepository {
  constructor(private readonly client: SupabaseClient) {}

  async upsertGoogleUser(profile: GoogleProfile, at: Date): Promise<{ user: AppUser; created: boolean }> {
    const fields = {
      email: profile.email,
      name: profile.name,
      picture: profile.picture,
      last_sign_in_at: at.toISOString(),
    };

    const existing = await this.update(profile.sub, fields);
    if (existing) return { user: existing, created: false };

    const inserted = await this.client
      .from(TABLE)
      .insert({ google_sub: profile.sub, ...fields })
      .select("id, email, name, picture")
      .single();
    if (!inserted.error) return { user: toUser(this.parse("insert", inserted.data)), created: true };

    // Two first sign-ins raced and the other one inserted first.
    if (inserted.error.code === UNIQUE_VIOLATION) {
      const raced = await this.update(profile.sub, fields);
      if (raced) return { user: raced, created: false };
    }
    throw new ProgressStoreUnavailableError("user_insert", inserted.error);
  }

  async count(): Promise<number> {
    const { count, error } = await this.client.from(TABLE).select("id", { count: "exact", head: true });
    if (error) throw new ProgressStoreUnavailableError("user_count", error);
    return count ?? 0;
  }

  /** Refreshes an existing user's profile; returns null if there is no such user. */
  private async update(googleSub: string, fields: Record<string, unknown>): Promise<AppUser | null> {
    const { data, error } = await this.client
      .from(TABLE)
      .update(fields)
      .eq("google_sub", googleSub)
      .select("id, email, name, picture");
    if (error) throw new ProgressStoreUnavailableError("user_update", error);
    const rows = z.array(z.unknown()).parse(data ?? []);
    return rows[0] ? toUser(this.parse("user_update", rows[0])) : null;
  }

  private parse(operation: string, row: unknown) {
    const parsed = UserRowSchema.safeParse(row);
    if (!parsed.success) throw new ProgressStoreUnavailableError(operation, parsed.error);
    return parsed.data;
  }
}
