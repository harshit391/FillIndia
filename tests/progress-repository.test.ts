import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { JsonFileProgressRepository, ProgressStoreCorruptError } from "@/server/repositories/progress-repository";
import { createProgressService, TripNotFoundError } from "@/server/services/progress-service";

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "fillindia-"));
  file = path.join(dir, "nested", "progress.json");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("JsonFileProgressRepository", () => {
  it("treats a missing file as no progress", async () => {
    const repo = new JsonFileProgressRepository(file);
    expect(await repo.read()).toEqual({ completed: new Map(), updatedAt: null });
  });

  it("persists completions and keeps the first completion time", async () => {
    const repo = new JsonFileProgressRepository(file);
    const first = await repo.markCompleted("KA-02", new Date("2026-01-01T00:00:00.000Z"));
    const again = await repo.markCompleted("KA-02", new Date("2026-06-01T00:00:00.000Z"));
    expect(again).toEqual(first);

    const reloaded = await new JsonFileProgressRepository(file).read();
    expect(reloaded.completed.get("KA-02")).toEqual({ completedAt: "2026-01-01T00:00:00.000Z" });
  });

  it("clears completions idempotently", async () => {
    const repo = new JsonFileProgressRepository(file);
    await repo.markCompleted("KA-02", new Date());
    await repo.clearCompleted("KA-02");
    await repo.clearCompleted("KA-02");
    expect((await repo.read()).completed.size).toBe(0);
  });

  it("does not lose updates under concurrent writes", async () => {
    const repo = new JsonFileProgressRepository(file);
    const ids = Array.from({ length: 40 }, (_, i) => `KA-${String(i).padStart(2, "0")}`);
    await Promise.all(ids.map((id) => repo.markCompleted(id, new Date())));
    expect((await repo.read()).completed.size).toBe(40);
  });

  it("refuses to overwrite a corrupt file", async () => {
    const repo = new JsonFileProgressRepository(file);
    await repo.markCompleted("KA-01", new Date());
    await writeFile(file, "{ not json", "utf8");

    await expect(repo.read()).rejects.toBeInstanceOf(ProgressStoreCorruptError);
    await expect(repo.markCompleted("KA-02", new Date())).rejects.toBeInstanceOf(ProgressStoreCorruptError);
    expect(await readFile(file, "utf8")).toBe("{ not json");

    // Once the file is repaired, the write queue keeps working after the failure.
    await writeFile(file, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), completed: {} }), "utf8");
    await repo.markCompleted("KA-02", new Date());
    expect((await repo.read()).completed.has("KA-02")).toBe(true);
  });
});

describe("progress service", () => {
  it("rejects unknown trips", async () => {
    const service = createProgressService(new JsonFileProgressRepository(file));
    await expect(service.setTripCompletion("ZZ-99", true)).rejects.toBeInstanceOf(TripNotFoundError);
  });

  it("returns completed ids in catalogue order", async () => {
    const service = createProgressService(new JsonFileProgressRepository(file));
    await service.setTripCompletion("KA-02", true);
    await service.setTripCompletion("HP-01", true);
    const snapshot = await service.getSnapshot();
    expect(snapshot.completedTripIds).toEqual(["HP-01", "KA-02"]);
    expect(snapshot.updatedAt).not.toBeNull();

    expect(await service.setTripCompletion("KA-02", false)).toEqual({
      tripId: "KA-02",
      completed: false,
      completedAt: null,
    });
  });
});
