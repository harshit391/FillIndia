import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createSupabaseServerClient } from "@/server/integrations/supabase/client";
import { SupabaseProgressRepository } from "@/server/repositories/supabase-progress-repository";
import { SupabaseUserRepository } from "@/server/repositories/supabase-user-repository";

/**
 * Runs against the real Supabase project when SUPABASE_URL and
 * SUPABASE_SECRET_KEY are in .env.local (see vitest.config.mts); skipped
 * otherwise. It creates two throwaway accounts (Google sub "fillindia-live-test-…")
 * and deletes them afterwards, which also deletes their progress, so real
 * users are never touched.
 */
const url = process.env.SUPABASE_TEST_URL;
const key = process.env.SUPABASE_TEST_SECRET_KEY;
const SUBS = ["fillindia-live-test-a", "fillindia-live-test-b"];

// Real network calls: allow for a cold start on the first request.
describe.skipIf(!url || !key)("Supabase repositories (live)", { timeout: 20_000 }, () => {
  // Created in beforeAll: the describe body still runs (to collect tests) when skipped.
  let client: SupabaseClient;
  let progress: SupabaseProgressRepository;
  let users: SupabaseUserRepository;
  let userA: string;
  let userB: string;

  const deleteTestUsers = () => client.from("app_users").delete().in("google_sub", SUBS);

  beforeAll(async () => {
    client = createSupabaseServerClient(url!, key!);
    progress = new SupabaseProgressRepository(client);
    users = new SupabaseUserRepository(client);

    const probe = await client.from("app_users").select("id", { head: true, count: "exact" });
    if (probe.error) {
      throw new Error(
        `Supabase tables missing (${probe.error.message}). Run supabase/migrations/20261230000000_google_users.sql in the SQL Editor.`,
      );
    }
    await deleteTestUsers();
  });

  afterAll(async () => {
    await deleteTestUsers();
  });

  it("creates an account once per Google sub and refreshes its profile", async () => {
    const first = await users.upsertGoogleUser(
      { sub: SUBS[0]!, email: "a@example.com", name: "Live A", picture: null },
      new Date(),
    );
    expect(first.created).toBe(true);
    const again = await users.upsertGoogleUser(
      { sub: SUBS[0]!, email: "a2@example.com", name: "Live A", picture: null },
      new Date(),
    );
    expect(again).toMatchObject({ created: false, user: { id: first.user.id, email: "a2@example.com" } });
    userA = first.user.id;

    const before = await users.count();
    userB = (
      await users.upsertGoogleUser({ sub: SUBS[1]!, email: "b@example.com", name: "Live B", picture: null }, new Date())
    ).user.id;
    expect(await users.count()).toBe(before + 1);
  });

  it("marks a trip completed and keeps the first completion time", async () => {
    const at = new Date("2026-01-02T03:04:05.000Z");
    expect(await progress.markCompleted(userA, "KA-02", at)).toEqual({ completedAt: "2026-01-02T03:04:05.000Z" });
    const again = await progress.markCompleted(userA, "KA-02", new Date("2027-01-01T00:00:00.000Z"));
    expect(again.completedAt).toBe("2026-01-02T03:04:05.000Z");
    expect((await progress.read(userA)).completed.get("KA-02")).toEqual({ completedAt: "2026-01-02T03:04:05.000Z" });
  });

  it("keeps users' progress separate", async () => {
    await progress.markCompleted(userB, "GA-01", new Date());
    expect([...(await progress.read(userA)).completed.keys()]).toEqual(["KA-02"]);
    expect([...(await progress.read(userB)).completed.keys()]).toEqual(["GA-01"]);

    await progress.clearCompleted(userB, "KA-02");
    expect((await progress.read(userA)).completed.has("KA-02")).toBe(true);
  });

  it("stores sharing settings, enforces unique handles and finds by token", async ({ skip }) => {
    // Needs supabase/migrations/20261231000000_sharing.sql; skipped (with a hint) until it has been run.
    const probe = await client.from("app_users").select("handle").limit(1);
    if (probe.error) {
      console.warn(`Skipping live sharing test: ${probe.error.message}. Run 20261231000000_sharing.sql.`);
      skip();
    }
    const handle = `live_test_${Date.now().toString(36)}`.slice(0, 20);
    const updated = await users.updateSharing(userA, { handle, profilePublic: true, showTrips: false });
    expect(updated).toMatchObject({ handle, profilePublic: true, showTrips: false, showPhoto: true });
    expect((await users.findByHandle(handle))?.userId).toBe(userA);
    await expect(users.updateSharing(userB, { handle })).rejects.toThrow(/taken/);

    const withToken = await users.setShareToken(userA, "live-test-token-" + "x".repeat(27));
    expect((await users.findByShareToken(withToken.shareToken!))?.userId).toBe(userA);
    await users.setShareToken(userA, null);
    expect(await users.findByShareToken(withToken.shareToken!)).toBeNull();
  });

  it("stores each user's travel plan in order and enforces the size limit", async ({ skip }) => {
    // Needs supabase/migrations/20270102000000_travel_plan.sql; skipped (with a hint) until it has been run.
    const probe = await client.from("app_users").select("travel_plan").limit(1);
    if (probe.error) {
      console.warn(`Skipping live travel plan test: ${probe.error.message}. Run 20270102000000_travel_plan.sql.`);
      skip();
    }
    expect(await users.getPlan(userA)).toEqual([]);
    expect(await users.setPlan(userA, ["KL-01", "GA-01", "HP-01"])).toEqual(["KL-01", "GA-01", "HP-01"]);
    expect(await users.setPlan(userA, ["HP-01", "KL-01"])).toEqual(["HP-01", "KL-01"]);
    expect(await users.getPlan(userA)).toEqual(["HP-01", "KL-01"]);
    expect(await users.getPlan(userB)).toEqual([]);
    expect(await users.getPlan("00000000-0000-4000-8000-000000000000")).toBeNull();
    // The database's own check (cardinality <= 100) backs up the app's validation.
    const tooMany = Array.from({ length: 101 }, (_, i) => `KA-${String(i % 100).padStart(2, "0")}`);
    await expect(users.setPlan(userA, tooMany)).rejects.toThrow();
    expect(await users.getPlan(userA)).toEqual(["HP-01", "KL-01"]);
  });

  it("handles concurrent writes and idempotent clears", async () => {
    await Promise.all([1, 2, 3].map(() => progress.markCompleted(userA, "HP-01", new Date())));
    expect((await progress.read(userA)).completed.has("HP-01")).toBe(true);
    await progress.clearCompleted(userA, "HP-01");
    await progress.clearCompleted(userA, "HP-01");
    expect((await progress.read(userA)).completed.has("HP-01")).toBe(false);
  });
});
