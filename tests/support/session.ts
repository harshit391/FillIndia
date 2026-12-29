import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { SessionUser } from "@/features/auth/schemas/auth";
import { createSessionToken, SESSION_COOKIE } from "@/server/auth/session";
import { JsonFileStore } from "@/server/repositories/json-file-store";

export const alice: SessionUser = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alice@example.com",
  name: "Alice",
  picture: null,
};

export const bob: SessionUser = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "bob@example.com",
  name: "Bob",
  picture: null,
};

/** A `Cookie` header value for a signed-in user. */
export async function sessionCookie(user: SessionUser): Promise<string> {
  return `${SESSION_COOKIE}=${await createSessionToken(user)}`;
}

/**
 * Points the app's shared repositories at a fresh JSON file store in a temp
 * directory (the same globalThis slot progress-service uses).
 */
export async function useTempStore() {
  const dir = await mkdtemp(path.join(tmpdir(), "fillindia-test-"));
  const store = new JsonFileStore(path.join(dir, "store.json"));
  (globalThis as { fillIndiaRepositories?: unknown }).fillIndiaRepositories = { progress: store, users: store };
  return {
    store,
    file: path.join(dir, "store.json"),
    cleanUp: () => rm(dir, { recursive: true, force: true }),
  };
}
