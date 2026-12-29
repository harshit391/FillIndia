import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { HandleSchema } from "@/features/sharing/schemas/sharing";
import { HandleTakenError } from "@/server/repositories/progress-repository";
import type { JsonFileStore } from "@/server/repositories/json-file-store";
import { createProgressService } from "@/server/services/progress-service";
import { createSharingService, SharingNotReadyError } from "@/server/services/sharing-service";

import { sessionCookie, useTempStore } from "./support/session";

vi.mock("next/server", () => ({ connection: async () => {} }));

let store: JsonFileStore;
let cleanUp: () => Promise<void>;
let owner: { id: string; email: string; name: string; picture: string | null };
let other: typeof owner;

const sharing = () => createSharingService(() => ({ progress: store, users: store }));
const progress = () => createProgressService(() => ({ progress: store, users: store }));

beforeAll(async () => {
  ({ store, cleanUp } = await useTempStore());
  owner = (
    await store.upsertGoogleUser(
      { sub: "owner", email: "owner@example.com", name: "Asha Rao", picture: "https://lh3.googleusercontent.com/a/x" },
      new Date(),
    )
  ).user;
  other = (
    await store.upsertGoogleUser({ sub: "other", email: "o@example.com", name: "Other", picture: null }, new Date())
  ).user;
  await progress().setTripCompletion(owner.id, "KA-02", true);
  await progress().setTripCompletion(owner.id, "HP-01", true);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterAll(async () => {
  await cleanUp();
  vi.restoreAllMocks();
});

describe("HandleSchema", () => {
  it.each([
    ["Asha_Rao", "asha_rao"],
    ["  traveller1  ", "traveller1"],
  ])("normalises %s", (input, expected) => {
    expect(HandleSchema.parse(input)).toBe(expected);
  });

  it.each(["ab", "a".repeat(21), "has space", "dash-ed", "emoji🙂", "admin", "API"])("rejects %s", (input) => {
    expect(HandleSchema.safeParse(input).success).toBe(false);
  });
});

describe("sharing service", () => {
  it("is off by default", async () => {
    expect(await sharing().getSettings(owner.id)).toEqual({
      handle: null,
      profilePublic: false,
      shareToken: null,
      publicName: null,
      showPhoto: true,
      showTrips: true,
    });
  });

  it("needs a username before going public", async () => {
    await expect(sharing().updateSettings(owner.id, { profilePublic: true })).rejects.toBeInstanceOf(
      SharingNotReadyError,
    );
  });

  it("shows a public profile by handle, without email or IDs", async () => {
    await sharing().updateSettings(owner.id, { handle: "asha", profilePublic: true });
    const view = await sharing().getPublicViewByHandle("ASHA");
    expect(view).toEqual({
      displayName: "Asha Rao",
      picture: "https://lh3.googleusercontent.com/a/x",
      handle: "asha",
      completedTripIds: ["HP-01", "KA-02"],
      trips: [
        { id: "HP-01", completedAt: expect.any(String) },
        { id: "KA-02", completedAt: expect.any(String) },
      ],
    });
    expect(JSON.stringify(view)).not.toContain("owner@example.com");
    expect(JSON.stringify(view)).not.toContain(owner.id);
  });

  it("respects the photo and trip-list toggles and the display name", async () => {
    await sharing().updateSettings(owner.id, { showPhoto: false, showTrips: false, publicName: "Asha R." });
    const view = await sharing().getPublicViewByHandle("asha");
    expect(view).toMatchObject({ displayName: "Asha R.", picture: null, trips: null });
    expect(view?.completedTripIds).toHaveLength(2);
  });

  it("hides the profile again when it is turned off or the handle is removed", async () => {
    await sharing().updateSettings(owner.id, { profilePublic: false });
    expect(await sharing().getPublicViewByHandle("asha")).toBeNull();

    await sharing().updateSettings(owner.id, { profilePublic: true });
    const cleared = await sharing().updateSettings(owner.id, { handle: null });
    expect(cleared).toMatchObject({ handle: null, profilePublic: false });
  });

  it("rejects a handle someone else has", async () => {
    await sharing().updateSettings(other.id, { handle: "taken_name" });
    await expect(sharing().updateSettings(owner.id, { handle: "taken_name" })).rejects.toBeInstanceOf(HandleTakenError);
  });

  it("creates, rotates and disables the private link", async () => {
    const first = (await sharing().rotateLink(owner.id)).shareToken!;
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await sharing().getPublicViewByToken(first)).not.toBeNull();

    const second = (await sharing().rotateLink(owner.id)).shareToken!;
    expect(second).not.toBe(first);
    expect(await sharing().getPublicViewByToken(first)).toBeNull();
    expect(await sharing().getPublicViewByToken(second)).not.toBeNull();

    await sharing().disableLink(owner.id);
    expect(await sharing().getPublicViewByToken(second)).toBeNull();
    expect(await sharing().getPublicViewByToken("not-a-token")).toBeNull();
  });
});

describe("sharing API", () => {
  const BASE = "http://localhost:3000";
  const put = (body: unknown, cookie: string) =>
    new Request(`${BASE}/api/me/sharing`, {
      method: "PUT",
      headers: { "content-type": "application/json", host: "localhost:3000", cookie },
      body: JSON.stringify(body),
    });

  it("needs a signed-in user", async () => {
    const { GET, PUT } = await import("@/app/api/me/sharing/route");
    expect((await GET(new Request(`${BASE}/api/me/sharing`))).status).toBe(401);
    expect((await PUT(put({ profilePublic: true }, ""))).status).toBe(401);
  });

  it("treats a session for a deleted account as signed out", async () => {
    const { GET } = await import("@/app/api/me/sharing/route");
    const ghost = { id: "99999999-9999-4999-8999-999999999999", email: "g@example.com", name: "Ghost", picture: null };
    const res = await GET(new Request(`${BASE}/api/me/sharing`, { headers: { cookie: await sessionCookie(ghost) } }));
    expect(res.status).toBe(401);
  });

  it("returns 409 for a taken username and 400 for invalid input", async () => {
    const { PUT } = await import("@/app/api/me/sharing/route");
    const cookie = await sessionCookie(owner);
    const taken = await PUT(put({ handle: "taken_name" }, cookie));
    expect(taken.status).toBe(409);
    expect((await taken.json()).error.code).toBe("conflict");
    expect((await PUT(put({ handle: "no spaces" }, cookie))).status).toBe(400);
    expect((await PUT(put({ email: "x@y.z" }, cookie))).status).toBe(400);
  });

  it.each([
    ["story", 1080, 1920],
    ["post", 1080, 1350],
    ["square", 1080, 1080],
  ])(
    "renders a %s PNG at %ix%i",
    async (format, width, height) => {
      const { GET } = await import("@/app/api/me/share-image/route");
      const res = await GET(
        new Request(`${BASE}/api/me/share-image?format=${format}`, { headers: { cookie: await sessionCookie(owner) } }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("cache-control")).toContain("no-store");
      const png = Buffer.from(await res.arrayBuffer());
      // PNG signature, then the IHDR chunk holds width and height.
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(width);
      expect(png.readUInt32BE(20)).toBe(height);
    },
    30_000,
  );

  it("rejects an unknown image format", async () => {
    const { GET } = await import("@/app/api/me/share-image/route");
    const res = await GET(
      new Request(`${BASE}/api/me/share-image?format=poster`, { headers: { cookie: await sessionCookie(owner) } }),
    );
    expect(res.status).toBe(400);
  });
});
