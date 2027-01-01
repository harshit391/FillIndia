import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import {
  HandleTakenError,
  ProgressStoreUnavailableError,
  type AppUser,
  type GoogleProfile,
  type SharingPatch,
  type SharingRecord,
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

const SHARING_COLUMNS = "id, name, picture, handle, profile_public, share_token, public_name, show_photo, show_trips";

const SharingRowSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  picture: z.string().nullable(),
  handle: z.string().nullable(),
  profile_public: z.boolean(),
  share_token: z.string().nullable(),
  public_name: z.string().nullable(),
  show_photo: z.boolean(),
  show_trips: z.boolean(),
});

function toSharingRecord(row: z.infer<typeof SharingRowSchema>): SharingRecord {
  return {
    userId: row.id,
    name: row.name,
    picture: row.picture,
    handle: row.handle,
    profilePublic: row.profile_public,
    shareToken: row.share_token,
    publicName: row.public_name,
    showPhoto: row.show_photo,
    showTrips: row.show_trips,
  };
}

/** App field names to `app_users` column names. */
const PATCH_COLUMNS: Record<keyof SharingPatch, string> = {
  handle: "handle",
  profilePublic: "profile_public",
  publicName: "public_name",
  showPhoto: "show_photo",
  showTrips: "show_trips",
};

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

  async getSharing(userId: string): Promise<SharingRecord | null> {
    return this.findOne("sharing_get", "id", userId);
  }

  async updateSharing(userId: string, patch: SharingPatch): Promise<SharingRecord> {
    const columns = Object.fromEntries(
      Object.entries(patch).map(([key, value]) => [PATCH_COLUMNS[key as keyof SharingPatch], value]),
    );
    const { data, error } = await this.client.from(TABLE).update(columns).eq("id", userId).select(SHARING_COLUMNS);
    // handle is the only user-chosen unique column, so a unique violation here means it's taken.
    if (error?.code === UNIQUE_VIOLATION && patch.handle) throw new HandleTakenError(patch.handle);
    if (error) throw new ProgressStoreUnavailableError("sharing_update", error);
    return this.single("sharing_update", data);
  }

  async setShareToken(userId: string, token: string | null): Promise<SharingRecord> {
    const { data, error } = await this.client
      .from(TABLE)
      .update({ share_token: token })
      .eq("id", userId)
      .select(SHARING_COLUMNS);
    if (error) throw new ProgressStoreUnavailableError("sharing_token", error);
    return this.single("sharing_token", data);
  }

  findByHandle(handle: string): Promise<SharingRecord | null> {
    return this.findOne("sharing_by_handle", "handle", handle);
  }

  findByShareToken(token: string): Promise<SharingRecord | null> {
    return this.findOne("sharing_by_token", "share_token", token);
  }

  async findByEmail(email: string): Promise<(AppUser & { googleSub: string }) | null> {
    const { data, error } = await this.client
      .from(TABLE)
      .select("id, email, name, picture, google_sub")
      // Case-insensitive exact match: escape ilike's wildcards (%, _ and \).
      .ilike("email", email.replace(/[%_\\]/g, "\\$&"))
      .order("created_at", { ascending: true })
      .limit(1);
    if (error) throw new ProgressStoreUnavailableError("user_by_email", error);
    const rows = z.array(UserRowSchema.extend({ google_sub: z.string() })).safeParse(data ?? []);
    if (!rows.success) throw new ProgressStoreUnavailableError("user_by_email", rows.error);
    const row = rows.data[0];
    return row
      ? { id: row.id, email: row.email, name: row.name, picture: row.picture, googleSub: row.google_sub }
      : null;
  }

  async setGoogleSub(userId: string, googleSub: string): Promise<void> {
    const { error } = await this.client.from(TABLE).update({ google_sub: googleSub }).eq("id", userId);
    if (error) throw new ProgressStoreUnavailableError("user_set_google_sub", error);
  }

  async getPlan(userId: string): Promise<string[] | null> {
    const { data, error } = await this.client.from(TABLE).select("travel_plan").eq("id", userId).limit(1);
    if (error) throw new ProgressStoreUnavailableError("plan_get", error);
    return this.planFrom("plan_get", data);
  }

  async setPlan(userId: string, tripIds: readonly string[]): Promise<string[] | null> {
    const { data, error } = await this.client
      .from(TABLE)
      .update({ travel_plan: tripIds })
      .eq("id", userId)
      .select("travel_plan");
    if (error) throw new ProgressStoreUnavailableError("plan_set", error);
    return this.planFrom("plan_set", data);
  }

  private planFrom(operation: string, data: unknown): string[] | null {
    const rows = z.array(z.object({ travel_plan: z.array(z.string()) })).safeParse(data ?? []);
    if (!rows.success) throw new ProgressStoreUnavailableError(operation, rows.error);
    return rows.data[0]?.travel_plan ?? null;
  }

  private async findOne(operation: string, column: string, value: string): Promise<SharingRecord | null> {
    const { data, error } = await this.client.from(TABLE).select(SHARING_COLUMNS).eq(column, value).limit(1);
    if (error) throw new ProgressStoreUnavailableError(operation, error);
    const rows = z.array(SharingRowSchema).safeParse(data ?? []);
    if (!rows.success) throw new ProgressStoreUnavailableError(operation, rows.error);
    return rows.data[0] ? toSharingRecord(rows.data[0]) : null;
  }

  private single(operation: string, data: unknown): SharingRecord {
    const rows = z.array(SharingRowSchema).safeParse(data ?? []);
    if (!rows.success) throw new ProgressStoreUnavailableError(operation, rows.error);
    if (!rows.data[0]) throw new ProgressStoreUnavailableError(operation, "user not found");
    return toSharingRecord(rows.data[0]);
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
