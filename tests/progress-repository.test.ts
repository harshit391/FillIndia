import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { JsonFileStore } from "@/server/repositories/json-file-store";
import { ProgressStoreCorruptError } from "@/server/repositories/progress-repository";
import { createAuthService, createProgressService, TripNotFoundError } from "@/server/services/progress-service";

import { alice, bob } from "./support/session";

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "fillindia-"));
  file = path.join(dir, "nested", "store.json");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const profile = (sub: string, email = `${sub}@example.com`) => ({ sub, email, name: sub, picture: null });

describe("JsonFileStore progress", () => {
  it("treats a missing file as no progress", async () => {
    const store = new JsonFileStore(file);
    expect(await store.read(alice.id)).toEqual({ completed: new Map(), updatedAt: null });
  });

  it("persists completions per user and keeps the first completion time", async () => {
    const store = new JsonFileStore(file);
    const first = await store.markCompleted(alice.id, "KA-02", new Date("2026-01-01T00:00:00.000Z"));
    const again = await store.markCompleted(alice.id, "KA-02", new Date("2026-06-01T00:00:00.000Z"));
    expect(again).toEqual(first);

    const reloaded = new JsonFileStore(file);
    expect((await reloaded.read(alice.id)).completed.get("KA-02")).toEqual({
      completedAt: "2026-01-01T00:00:00.000Z",
    });
    expect((await reloaded.read(bob.id)).completed.size).toBe(0);
  });

  it("clears completions idempotently, for that user only", async () => {
    const store = new JsonFileStore(file);
    await store.markCompleted(alice.id, "KA-02", new Date());
    await store.markCompleted(bob.id, "KA-02", new Date());
    await store.clearCompleted(alice.id, "KA-02");
    await store.clearCompleted(alice.id, "KA-02");
    expect((await store.read(alice.id)).completed.size).toBe(0);
    expect((await store.read(bob.id)).completed.has("KA-02")).toBe(true);
  });

  it("does not lose updates under concurrent writes", async () => {
    const store = new JsonFileStore(file);
    const ids = Array.from({ length: 40 }, (_, i) => `KA-${String(i).padStart(2, "0")}`);
    await Promise.all(ids.map((id) => store.markCompleted(alice.id, id, new Date())));
    expect((await store.read(alice.id)).completed.size).toBe(40);
  });

  it("refuses to overwrite a corrupt file", async () => {
    const store = new JsonFileStore(file);
    await store.markCompleted(alice.id, "KA-01", new Date());
    await writeFile(file, "{ not json", "utf8");

    await expect(store.read(alice.id)).rejects.toBeInstanceOf(ProgressStoreCorruptError);
    await expect(store.markCompleted(alice.id, "KA-02", new Date())).rejects.toBeInstanceOf(ProgressStoreCorruptError);
    expect(await readFile(file, "utf8")).toBe("{ not json");
  });

  it("upgrades a pre-sign-in (v1) file and lets the first user adopt its trips", async () => {
    await writeFile(
      file.replace("nested", ""),
      JSON.stringify({
        version: 1,
        updatedAt: "2026-01-01T00:00:00.000Z",
        completed: { "HP-01": { completedAt: "2026-01-01T00:00:00.000Z" } },
      }),
      "utf8",
    );
    const store = new JsonFileStore(file.replace("nested", ""));
    expect(await store.adoptOwnerless(alice.id)).toBe(1);
    expect((await store.read(alice.id)).completed.has("HP-01")).toBe(true);
    expect(await store.adoptOwnerless(bob.id)).toBe(0);
  });
});

describe("JsonFileStore users", () => {
  it("creates a user once per Google account and refreshes the profile", async () => {
    const store = new JsonFileStore(file);
    const first = await store.upsertGoogleUser(profile("g-1"), new Date());
    expect(first.created).toBe(true);

    const again = await store.upsertGoogleUser(profile("g-1", "new@example.com"), new Date());
    expect(again.created).toBe(false);
    expect(again.user.id).toBe(first.user.id);
    expect(again.user.email).toBe("new@example.com");

    await store.upsertGoogleUser(profile("g-2"), new Date());
    expect(await store.count()).toBe(2);
  });
});

describe("services", () => {
  const services = (store: JsonFileStore) => {
    const repositories = () => ({ progress: store, users: store });
    return { progress: createProgressService(repositories), auth: createAuthService(repositories) };
  };

  it("rejects unknown trips", async () => {
    const { progress } = services(new JsonFileStore(file));
    await expect(progress.setTripCompletion(alice.id, "ZZ-99", true)).rejects.toBeInstanceOf(TripNotFoundError);
  });

  it("returns a user's completed ids in catalogue order", async () => {
    const { progress } = services(new JsonFileStore(file));
    await progress.setTripCompletion(alice.id, "KA-02", true);
    await progress.setTripCompletion(alice.id, "HP-01", true);
    const snapshot = await progress.getSnapshot(alice.id);
    expect(snapshot.completedTripIds).toEqual(["HP-01", "KA-02"]);
    expect(snapshot.updatedAt).not.toBeNull();
  });

  it("gives ownerless progress to the first account only", async () => {
    const legacyFile = path.join(dir, "legacy.json");
    await writeFile(
      legacyFile,
      JSON.stringify({
        version: 1,
        updatedAt: "2026-01-01T00:00:00.000Z",
        completed: { "GA-01": { completedAt: "2026-01-01T00:00:00.000Z" } },
      }),
    );
    const store = new JsonFileStore(legacyFile);
    const { auth, progress } = services(store);

    const first = await auth.signInWithGoogle(profile("first"));
    const second = await auth.signInWithGoogle(profile("second"));
    expect((await progress.getSnapshot(first.id)).completedTripIds).toEqual(["GA-01"]);
    expect((await progress.getSnapshot(second.id)).completedTripIds).toEqual([]);
  });
});
