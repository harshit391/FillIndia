import "server-only";

import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import { TripIdSchema } from "@/features/trips/schemas/trip";
import {
  HandleTakenError,
  ProgressStoreCorruptError,
  type AppUser,
  type CompletionRecord,
  type GoogleProfile,
  type ProgressData,
  type ProgressRepository,
  type SharingPatch,
  type SharingRecord,
  type UserRepository,
} from "@/server/repositories/progress-repository";

const CompletionsSchema = z.record(TripIdSchema, z.object({ completedAt: z.iso.datetime() }));

const StoreSchema = z.object({
  version: z.literal(2),
  updatedAt: z.iso.datetime(),
  users: z.record(
    z.uuid(),
    z.object({
      googleSub: z.string().min(1),
      email: z.string(),
      name: z.string(),
      picture: z.string().nullable(),
      createdAt: z.iso.datetime(),
      lastSignInAt: z.iso.datetime(),
      // Sharing settings (optional so files from before sharing still load).
      handle: z.string().nullable().optional(),
      profilePublic: z.boolean().optional(),
      shareToken: z.string().nullable().optional(),
      publicName: z.string().nullable().optional(),
      showPhoto: z.boolean().optional(),
      showTrips: z.boolean().optional(),
      /** Travel plan, first trip to visit first (optional for older files). */
      plan: z.array(TripIdSchema).optional(),
    }),
  ),
  progress: z.record(z.uuid(), CompletionsSchema),
  /** Completions from before sign-in existed; adopted by the first account. */
  ownerless: CompletionsSchema,
});

/** The single-owner format used before Google sign-in. Read and upgraded automatically. */
const StoreV1Schema = z.object({ version: z.literal(1), updatedAt: z.iso.datetime(), completed: CompletionsSchema });

type Store = z.infer<typeof StoreSchema>;
type StoredUser = Store["users"][string];

function toSharingRecord(userId: string, user: StoredUser): SharingRecord {
  return {
    userId,
    name: user.name,
    picture: user.picture,
    handle: user.handle ?? null,
    profilePublic: user.profilePublic ?? false,
    shareToken: user.shareToken ?? null,
    publicName: user.publicName ?? null,
    showPhoto: user.showPhoto ?? true,
    showTrips: user.showTrips ?? true,
  };
}

const RETRYABLE_FS_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

/**
 * Users and per-user progress in one local JSON file (development only).
 *
 * - Every read-modify-write runs through an in-process queue, so concurrent
 *   requests never lose updates.
 * - Writes go to a temp file that is renamed over the original, so a crash
 *   cannot leave half-written JSON.
 * - A file that exists but fails validation is never overwritten.
 *
 * Single server only. Deployments use Supabase.
 */
export class JsonFileStore implements ProgressRepository, UserRepository {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {}

  async read(userId: string): Promise<ProgressData> {
    const store = await this.load();
    const completions = store?.progress[userId] ?? {};
    const times = Object.values(completions).map((c) => c.completedAt);
    return {
      completed: new Map(Object.entries(completions)),
      updatedAt: times.length > 0 ? times.reduce((a, b) => (a > b ? a : b)) : null,
    };
  }

  markCompleted(userId: string, tripId: string, at: Date): Promise<CompletionRecord> {
    return this.mutate((store) => {
      const completions = (store.progress[userId] ??= {});
      const existing = completions[tripId];
      if (existing) return { changed: false, result: existing };
      const record = { completedAt: at.toISOString() };
      completions[tripId] = record;
      return { changed: true, result: record };
    }, at);
  }

  clearCompleted(userId: string, tripId: string): Promise<void> {
    return this.mutate((store) => {
      const completions = store.progress[userId];
      if (!completions || !(tripId in completions)) return { changed: false, result: undefined };
      delete completions[tripId];
      return { changed: true, result: undefined };
    }, new Date());
  }

  adoptOwnerless(userId: string): Promise<number> {
    return this.mutate((store) => {
      const entries = Object.entries(store.ownerless);
      if (entries.length === 0) return { changed: false, result: 0 };
      const completions = (store.progress[userId] ??= {});
      for (const [tripId, record] of entries) completions[tripId] ??= record;
      store.ownerless = {};
      return { changed: true, result: entries.length };
    }, new Date());
  }

  upsertGoogleUser(profile: GoogleProfile, at: Date): Promise<{ user: AppUser; created: boolean }> {
    return this.mutate((store) => {
      const now = at.toISOString();
      const existing = Object.entries(store.users).find(([, user]) => user.googleSub === profile.sub);
      const id = existing?.[0] ?? crypto.randomUUID();
      store.users[id] = {
        ...existing?.[1],
        googleSub: profile.sub,
        email: profile.email,
        name: profile.name,
        picture: profile.picture,
        createdAt: existing?.[1].createdAt ?? now,
        lastSignInAt: now,
      };
      const user = { id, email: profile.email, name: profile.name, picture: profile.picture };
      return { changed: true, result: { user, created: !existing } };
    }, at);
  }

  async count(): Promise<number> {
    return Object.keys((await this.load())?.users ?? {}).length;
  }

  async getSharing(userId: string): Promise<SharingRecord | null> {
    const user = (await this.load())?.users[userId];
    return user ? toSharingRecord(userId, user) : null;
  }

  updateSharing(userId: string, patch: SharingPatch): Promise<SharingRecord> {
    return this.mutate((store) => {
      const user = this.requireUser(store, userId);
      if (patch.handle) {
        const taken = Object.entries(store.users).some(([id, other]) => id !== userId && other.handle === patch.handle);
        if (taken) throw new HandleTakenError(patch.handle);
      }
      Object.assign(user, patch);
      return { changed: true, result: toSharingRecord(userId, user) };
    }, new Date());
  }

  setShareToken(userId: string, token: string | null): Promise<SharingRecord> {
    return this.mutate((store) => {
      const user = this.requireUser(store, userId);
      user.shareToken = token;
      return { changed: true, result: toSharingRecord(userId, user) };
    }, new Date());
  }

  async findByHandle(handle: string): Promise<SharingRecord | null> {
    const entry = Object.entries((await this.load())?.users ?? {}).find(([, user]) => user.handle === handle);
    return entry ? toSharingRecord(entry[0], entry[1]) : null;
  }

  async findByShareToken(token: string): Promise<SharingRecord | null> {
    const entry = Object.entries((await this.load())?.users ?? {}).find(([, user]) => user.shareToken === token);
    return entry ? toSharingRecord(entry[0], entry[1]) : null;
  }

  async findByEmail(email: string): Promise<(AppUser & { googleSub: string }) | null> {
    const matches = Object.entries((await this.load())?.users ?? {})
      .filter(([, user]) => user.email.toLowerCase() === email.toLowerCase())
      .sort(([, a], [, b]) => a.createdAt.localeCompare(b.createdAt));
    const [id, user] = matches[0] ?? [];
    return id && user
      ? { id, email: user.email, name: user.name, picture: user.picture, googleSub: user.googleSub }
      : null;
  }

  setGoogleSub(userId: string, googleSub: string): Promise<void> {
    return this.mutate((store) => {
      this.requireUser(store, userId).googleSub = googleSub;
      return { changed: true, result: undefined };
    }, new Date());
  }

  async getPlan(userId: string): Promise<string[] | null> {
    const user = (await this.load())?.users[userId];
    return user ? (user.plan ?? []) : null;
  }

  setPlan(userId: string, tripIds: readonly string[]): Promise<string[] | null> {
    return this.mutate((store) => {
      const user = store.users[userId];
      if (!user) return { changed: false, result: null };
      user.plan = [...tripIds];
      return { changed: true, result: [...tripIds] };
    }, new Date());
  }

  private requireUser(store: Store, userId: string): StoredUser {
    const user = store.users[userId];
    if (!user) throw new Error(`Unknown user ${userId}`);
    return user;
  }

  private mutate<T>(change: (store: Store) => { changed: boolean; result: T }, at: Date): Promise<T> {
    const run = async () => {
      const store: Store = (await this.load()) ?? {
        version: 2,
        updatedAt: at.toISOString(),
        users: {},
        progress: {},
        ownerless: {},
      };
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
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      throw new ProgressStoreCorruptError(this.file, error);
    }
    const current = StoreSchema.safeParse(json);
    if (current.success) return current.data;
    const v1 = StoreV1Schema.safeParse(json);
    if (v1.success) {
      return { version: 2, updatedAt: v1.data.updatedAt, users: {}, progress: {}, ownerless: v1.data.completed };
    }
    throw new ProgressStoreCorruptError(this.file, current.error);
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
