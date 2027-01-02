import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { SignJWT } from "jose";

import catalog from "../../src/features/trips/data/catalog.json" with { type: "json" };
import { E2E_BASE_URL, E2E_SESSION_SECRET, E2E_STORE_FILE } from "./constants";

const WHITE = "rgb(255, 255, 255)";

function rgb(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

function colourOf(id: string) {
  const trip = catalog.trips.find((t) => t.id === id);
  if (!trip) throw new Error(`No trip ${id}`);
  return rgb(trip.color);
}

const zone = (page: Page, id: string) => page.locator(`[data-map="interactive"] [data-trip-id="${id}"]`);

/**
 * Adds a user to the e2e server's JSON store, as a Google sign-in would. The
 * store re-reads its file on every operation, and tests run one at a time.
 */
function seedUser(id: string, name: string) {
  const store = existsSync(E2E_STORE_FILE)
    ? JSON.parse(readFileSync(E2E_STORE_FILE, "utf8"))
    : { version: 2, updatedAt: new Date().toISOString(), users: {}, progress: {}, ownerless: {} };
  const now = new Date().toISOString();
  store.users[id] = {
    googleSub: `e2e-${id}`,
    email: `${id}@example.com`,
    name,
    picture: null,
    createdAt: now,
    lastSignInAt: now,
  };
  writeFileSync(`${E2E_STORE_FILE}.seed`, JSON.stringify(store));
  renameSync(`${E2E_STORE_FILE}.seed`, E2E_STORE_FILE);
}

/**
 * Signs this browser in as a brand-new user: creates the account in the store
 * and sets a session cookie signed with the e2e server's SESSION_SECRET (the
 * same token the Google callback issues). Every test gets its own user.
 */
async function signIn(context: BrowserContext, name = "Test Traveller") {
  const id = crypto.randomUUID();
  seedUser(id, name);
  const token = await new SignJWT({ email: `${id}@example.com`, name, picture: null })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(id)
    .setIssuer("fillindia")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(E2E_SESSION_SECRET));
  await context.addCookies([{ name: "fillindia_session", value: token, url: E2E_BASE_URL }]);
  return { id, name };
}

async function openMap(page: Page) {
  await page.goto("/map");
  // The counter replaces its loading skeleton once progress has loaded.
  await expect(page.getByText(/^\d+ of 407 trips done$/)).toBeVisible();
}

test.describe("signed out", () => {
  test("can explore the map but not tick trips", async ({ page }) => {
    await page.goto("/map");
    await expect(page.getByText("Sign in to tick off trips and save your own map.")).toBeVisible();
    await expect(page.getByText(/trips done/)).toHaveCount(0);

    await zone(page, "UP-01").click();
    await expect(zone(page, "UP-01")).toHaveCSS("fill", WHITE);
    await expect(page.getByRole("checkbox", { name: "Trip completed" })).toBeDisabled();
  });

  test("sign-in links start Google sign-in and come back to the same page", async ({ page }) => {
    await page.goto("/map");
    const href = await page.getByRole("link", { name: "Sign in with Google" }).getAttribute("href");
    expect(href).toBe("/api/auth/login?returnTo=%2Fmap");

    const response = await page.request.get(href!, { maxRedirects: 0 });
    expect(response.status()).toBe(303);
    const google = new URL(response.headers()["location"]!);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("redirect_uri")).toBe(`${E2E_BASE_URL}/api/auth/callback`);
    expect(google.searchParams.get("code_challenge_method")).toBe("S256");
  });

  test("the sign-in page explains failures without echoing the URL", async ({ page }) => {
    // Scoped to <main>: Next.js also renders an (empty) role="alert" route announcer.
    const alert = page.getByRole("main").getByRole("alert");
    await page.goto("/sign-in?error=state");
    await expect(alert).toHaveText("Your sign-in link expired. Please try again.");
    await page.goto("/sign-in?error=<script>alert(1)</script>");
    await expect(alert).toHaveCount(0);
  });

  test("the overview invites signing in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Track your own India map")).toBeVisible();
  });
});

test.describe("signed in", () => {
  test("ticking a trip in the checklist fills its zone and is saved", async ({ page, context }) => {
    await signIn(context);
    await openMap(page);
    await expect(zone(page, "KA-02")).toHaveCSS("fill", WHITE);

    await page.getByRole("searchbox", { name: /search trips/i }).fill("KA-02");
    await page.getByRole("checkbox", { name: /KA-02/ }).check();

    await expect(zone(page, "KA-02")).toHaveCSS("fill", colourOf("KA-02"));
    await expect(page.getByText("1 of 407 trips done")).toBeVisible();

    await page.reload();
    await expect(zone(page, "KA-02")).toHaveCSS("fill", colourOf("KA-02"));
  });

  test("clicking a zone toggles it, and Undo reverts", async ({ page, context }) => {
    await signIn(context);
    await openMap(page);

    await zone(page, "RJ-01").click();
    await expect(zone(page, "RJ-01")).toHaveCSS("fill", colourOf("RJ-01"));
    await expect(page.getByRole("checkbox", { name: "Trip completed" })).toBeChecked();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(zone(page, "RJ-01")).toHaveCSS("fill", WHITE);
    await expect(page.getByRole("checkbox", { name: "Trip completed" })).not.toBeChecked();
  });

  test("the trip page toggle updates the map", async ({ page, context }) => {
    await signIn(context);
    await page.goto("/trips/GA-01");
    await page.getByRole("checkbox", { name: "Trip completed" }).check();
    await expect(page.getByText("Done! It's filled in on your map.")).toBeVisible();

    await page.goto("/map");
    await expect(zone(page, "GA-01")).toHaveCSS("fill", colourOf("GA-01"));
  });

  test("each account has its own map", async ({ page, context, browser }) => {
    await signIn(context, "Alice");
    await openMap(page);
    await zone(page, "HP-04").click();
    await expect(zone(page, "HP-04")).toHaveCSS("fill", colourOf("HP-04"));

    const otherContext = await browser.newContext();
    const other = await otherContext.newPage();
    await signIn(otherContext, "Bob");
    await openMap(other);
    await expect(zone(other, "HP-04")).toHaveCSS("fill", WHITE);
    await expect(other.getByText("0 of 407 trips done")).toBeVisible();
    await otherContext.close();
  });

  test("the account menu shows the user and signs out", async ({ page, context }) => {
    await signIn(context, "Asha Traveller");
    await page.goto("/");
    await page.getByRole("button", { name: "Account: Asha Traveller" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();

    await expect(page).toHaveURL(`${E2E_BASE_URL}/`);
    await expect(page.getByText("Track your own India map")).toBeVisible();
    expect((await context.cookies()).some((cookie) => cookie.name === "fillindia_session")).toBe(false);
  });
});

test("the trip page shows best months and the day-by-day plan", async ({ page }) => {
  await page.goto("/trips/HP-01");
  await expect(page.getByText("Best months to go")).toBeVisible();
  await expect(page.getByText("Mar–Jun, Oct–Nov (Dec–Jan for snow)")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Day-by-day plan" })).toBeVisible();
  const day1 = page.getByRole("list", { name: "Day 1 stops, in order" });
  await expect(day1.getByRole("listitem")).toHaveText([
    "Shimla Mall Road",
    "The Ridge & Christ Church",
    "Lakkar Bazaar",
    "Jakhu Temple (evening)",
  ]);
});

test.describe("trip filters", () => {
  test("filters by month, length and interest, with removable chips", async ({ page }) => {
    await page.goto("/trips");
    await page.getByLabel("When are you going?").selectOption("11");
    await page.getByLabel("Trip length").selectOption("2");
    await page.getByText("Heritage & forts", { exact: true }).click();
    await page.getByRole("button", { name: "Show trips" }).click();

    await expect(page).toHaveURL(/month=11/);
    await expect(page).toHaveURL(/length=2/);
    await expect(page).toHaveURL(/theme=heritage/);
    await expect(page.getByRole("link", { name: "Remove filter: Good in November" })).toBeVisible();
    const count = Number(
      (await page
        .getByRole("status")
        .filter({ hasText: /trips?$/ })
        .textContent())!.split(" ")[0],
    );
    expect(count).toBeGreaterThan(0);

    await page.getByRole("link", { name: "Remove filter: Weekend (2 days)" }).click();
    await expect(page).not.toHaveURL(/length=/);
    await expect(page).toHaveURL(/month=11/);
  });

  test("choosing a state implies its region", async ({ page }) => {
    await page.goto("/trips?state=Goa");
    await expect(page.getByLabel("Region")).toHaveValue("West India");
    await expect(page.getByRole("link", { name: "Remove filter: Goa" })).toBeVisible();
  });

  test("Surprise me opens a random trip that matches the filters", async ({ page }) => {
    await page.goto("/trips?state=Kerala");
    await page.getByRole("button", { name: "Surprise me" }).click();
    await expect(page).toHaveURL(/\/trips\/KL-\d{2}\?.*surprise=1/);
    await expect(page.getByRole("heading", { name: "Day-by-day plan" })).toBeVisible();
  });

  test("Surprise me uses what is selected, even before pressing Show trips", async ({ page }) => {
    await page.goto("/trips");
    await page.getByLabel("State or UT").selectOption("Goa");
    await page.getByLabel("Trip length").selectOption("2");
    await page.getByRole("button", { name: "Surprise me" }).click();
    await expect(page).toHaveURL(/\/trips\/GA-\d{2}\?.*surprise=1/);
  });

  test("Suggest another picks a new trip from the same filters", async ({ page }) => {
    await page.goto("/trips?state=Goa");
    await page.getByRole("button", { name: "Surprise me" }).click();
    await expect(page).toHaveURL(/\/trips\/GA-\d{2}\?/);
    const bar = page.getByRole("region", { name: "Surprise me" });
    await expect(bar).toContainText("Picked at random from");
    await expect(bar).toContainText("Goa");
    await expect(bar).toContainText("1 of");

    const seen = new Set([new URL(page.url()).pathname]);
    for (let i = 0; i < 3; i++) {
      const before = page.url();
      await bar.getByRole("button", { name: "Suggest another" }).click();
      await expect(page).not.toHaveURL(before);
      await expect(page).toHaveURL(/\/trips\/GA-\d{2}\?.*state=Goa/);
      const path = new URL(page.url()).pathname;
      expect(seen.has(path)).toBe(false);
      seen.add(path);
    }
    await expect(bar).toContainText("4 of");

    await bar.getByRole("link", { name: "Back to results" }).click();
    await expect(page).toHaveURL(/\/trips\?.*state=Goa/);
  });

  test("trip pages opened normally have no Surprise me bar", async ({ page }) => {
    await page.goto("/trips/GA-01");
    await expect(page.getByRole("heading", { name: "Day-by-day plan" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Surprise me" })).toHaveCount(0);
  });

  test("Surprise me explains when nothing matches", async ({ page }) => {
    await page.goto("/trips");
    await page.getByLabel("Search").fill("definitely-not-a-place");
    await page.getByRole("button", { name: "Surprise me" }).click();
    await expect(page).toHaveURL(/\/trips\?.*surprise=none/);
    await expect(page.getByText("Nothing to surprise you with:")).toBeVisible();
    await expect(page.getByLabel("Search")).toHaveValue("definitely-not-a-place");
  });

  test("the home page Surprise me picks a trip for this month", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Surprise me" }).click();
    await expect(page).toHaveURL(/\/trips\/[A-Z]{2,3}-\d{2}\?.*surprise=1/);
  });
});

test("unknown trips return a 404", async ({ page }) => {
  const response = await page.goto("/trips/ZZ-99");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

for (const path of [
  "/",
  "/map",
  "/trips",
  "/trips?month=11&length=2&theme=heritage",
  "/trips/HP-01",
  "/sign-in",
  "/settings/sharing",
]) {
  test(`no horizontal overflow on ${path}`, async ({ page }) => {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test.describe("map pan and zoom", () => {
  /** Current transform of the map content as { scale, x, y }. */
  const transform = (page: Page) =>
    page.locator('[data-map="interactive"] > div').evaluate((el) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      return { scale: m.a, x: m.e, y: m.f };
    });

  test("the whole map fits on screen without scrollbars", async ({ page }) => {
    await page.goto("/map");
    const viewport = page.locator('[data-map="interactive"]');
    await expect(viewport).toBeVisible();
    const box = (await viewport.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    const scrollable = await viewport.evaluate(
      (el) => el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth,
    );
    expect(scrollable).toBe(false);
  });

  test("wheel zooms toward the cursor and dragging moves the map without ticking zones", async ({
    page,
    context,
  }, info) => {
    test.skip(info.project.name === "mobile", "mouse gestures");
    await signIn(context);
    await openMap(page);
    const box = (await page.locator('[data-map="interactive"]').boundingBox())!;

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -400);
    // One wheel notch (100px) zooms about 1.5x.
    await expect.poll(async () => (await transform(page)).scale).toBeGreaterThan(1.4);

    const before = await transform(page);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 60, { steps: 8 });
    await page.mouse.up();
    const after = await transform(page);
    expect(after.x).toBeGreaterThan(before.x + 40);
    expect(after.y).toBeGreaterThan(before.y + 30);

    // The drag ended over a zone, but nothing was ticked.
    await expect(page.getByText("0 of 407 trips done")).toBeVisible();

    await page.getByRole("button", { name: "Reset zoom" }).click();
    await expect.poll(async () => (await transform(page)).scale).toBe(1);
  });

  test("two-finger pinch zooms, then one finger pans", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "touch gestures");
    await page.goto("/map");
    const viewport = page.locator('[data-map="interactive"]');
    const box = (await viewport.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    // Simulated touch pointers (Playwright has no multi-touch API).
    await viewport.evaluate(
      (el, { cx, cy }) => {
        const fire = (type: string, pointerId: number, x: number, y: number) =>
          el.dispatchEvent(
            new PointerEvent(type, {
              pointerId,
              pointerType: "touch",
              clientX: x,
              clientY: y,
              bubbles: true,
              isPrimary: pointerId === 1,
            }),
          );
        fire("pointerdown", 1, cx - 20, cy);
        fire("pointerdown", 2, cx + 20, cy);
        for (let i = 1; i <= 10; i++) {
          fire("pointermove", 1, cx - 20 - i * 8, cy);
          fire("pointermove", 2, cx + 20 + i * 8, cy);
        }
        fire("pointerup", 2, cx + 100, cy);
        // The remaining finger now pans.
        for (let i = 1; i <= 5; i++) fire("pointermove", 1, cx - 100 + i * 10, cy + i * 10);
        fire("pointerup", 1, cx - 50, cy + 50);
      },
      { cx, cy },
    );

    const view = await transform(page);
    expect(view.scale).toBeGreaterThan(2.5);
    expect(await viewport.evaluate((el) => el.style.touchAction)).toBe("none");
  });
});

test.describe("sharing", () => {
  test("a public profile shows the map to anyone, without the owner's email", async ({ page, context, browser }) => {
    test.skip(test.info().project.name === "mobile", "one viewport is enough for this flow");
    const me = await signIn(context, "Asha Traveller");
    expect((await page.request.put("/api/progress/KA-02", { data: { completed: true } })).ok()).toBe(true);
    const handle = `asha_${me.id.slice(0, 8)}`;

    await page.goto("/settings/sharing");
    await page.getByLabel("Make my map public").check();
    await page.getByLabel("Username").fill(handle);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(`127.0.0.1:3200/u/${handle}`)).toBeVisible();

    const visitorContext = await browser.newContext();
    const visitor = await visitorContext.newPage();
    await visitor.goto(`/u/${handle}`);
    await expect(visitor.getByRole("heading", { name: "Asha Traveller's India map" })).toBeVisible();
    await expect(visitor.locator('[data-trip-id="KA-02"][data-filled]')).toHaveCount(1);
    await expect(visitor.getByText("1 of 407 trips done")).toBeVisible();
    expect(await visitor.content()).not.toContain(`${me.id}@example.com`);
    await visitorContext.close();
  });

  test("a private link works until it is replaced", async ({ page, context, browser }) => {
    test.skip(test.info().project.name === "mobile", "one viewport is enough for this flow");
    await signIn(context, "Link Owner");
    await page.goto("/settings/sharing");
    await page.getByRole("button", { name: "Create private link" }).click();
    const firstLink = (await page.locator("code").textContent())!;
    expect(firstLink).toMatch(/\/s\/[A-Za-z0-9_-]{43}$/);

    const visitorContext = await browser.newContext();
    const visitor = await visitorContext.newPage();
    await visitor.goto(firstLink);
    await expect(visitor.getByRole("heading", { name: "Link Owner's India map" })).toBeVisible();

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Make a new link" }).click();
    await expect(page.locator("code")).not.toHaveText(firstLink);

    await visitor.goto(firstLink);
    await expect(visitor.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await visitorContext.close();
  });

  test("share images download as PNGs in Instagram sizes", async ({ page, context }) => {
    test.skip(test.info().project.name === "mobile", "one viewport is enough for this flow");
    await signIn(context);
    for (const [format, height] of [
      ["story", 1920],
      ["post", 1350],
      ["square", 1080],
    ] as const) {
      const res = await page.request.get(`/api/me/share-image?format=${format}`);
      expect(res.headers()["content-type"]).toBe("image/png");
      const png = await res.body();
      expect(png.readUInt32BE(16)).toBe(1080);
      expect(png.readUInt32BE(20)).toBe(height);
    }
  });

  test("the sharing page asks signed-out visitors to sign in", async ({ page }) => {
    await page.goto("/settings/sharing");
    await expect(page.getByText("Sign in to share your map.")).toBeVisible();
  });
});

test.describe("trip page map", () => {
  const tripZone = (page: Page, id: string) => page.locator(`[data-map="trip"] [data-trip-id="${id}"]`);

  test("colours the trips you've done, and updates when you tick this one", async ({ page, context }) => {
    await signIn(context);
    await page.goto("/trips/KA-01");
    await page.getByRole("checkbox", { name: "Trip completed" }).check();
    await expect(page.getByText("Done! It's filled in on your map.")).toBeVisible();

    await page.goto("/trips/KA-02");
    await expect(tripZone(page, "KA-01")).toHaveCSS("fill", colourOf("KA-01"));
    await expect(tripZone(page, "KA-03")).toHaveCSS("fill", WHITE);
    // The current trip is always shown in its colour.
    await expect(tripZone(page, "KA-02")).toHaveCSS("fill", colourOf("KA-02"));

    await page.goto("/trips/KA-03");
    await page.getByRole("checkbox", { name: "Trip completed" }).check();
    await page.goto("/trips/KA-02");
    await expect(tripZone(page, "KA-03")).toHaveCSS("fill", colourOf("KA-03"));
  });
});

test.describe("travel plan", () => {
  const planItems = (page: Page) =>
    page.getByRole("list", { name: "Travel plan, in visiting order" }).getByRole("listitem");

  test("asks signed-out visitors to sign in", async ({ page }) => {
    await page.goto("/plan");
    await expect(page.getByText("Sign in to make a travel plan.")).toBeVisible();
  });

  test("add trips from their pages, reorder them and remove one", async ({ page, context }) => {
    await signIn(context);
    await page.goto("/plan");
    await expect(page.getByText("Your travel plan is empty.")).toBeVisible();

    await page.goto("/trips/GA-01");
    await page.getByRole("button", { name: "Add to end of plan" }).click();
    await expect(page.getByText("Next up in your travel plan.")).toBeVisible();

    await page.goto("/trips/KL-01");
    await page.getByRole("button", { name: "Add to end of plan" }).click();
    await expect(page.getByText("Number 2 of 2 in your travel plan.")).toBeVisible();

    // "Add as next" puts it first.
    await page.goto("/trips/HP-01");
    await page.getByRole("button", { name: "Add as next trip" }).click();
    await expect(page.getByText("Next up in your travel plan.")).toBeVisible();

    await page.goto("/plan");
    await expect(planItems(page)).toHaveCount(3);
    await expect(planItems(page).nth(0)).toContainText("HP-01");
    await expect(planItems(page).nth(0)).toContainText("Next up");
    await expect(planItems(page).nth(1)).toContainText("GA-01");
    await expect(planItems(page).nth(2)).toContainText("KL-01");

    await page.getByRole("button", { name: /^Move KL-01 .* up$/ }).click();
    await expect(planItems(page).nth(1)).toContainText("KL-01");
    await page.getByRole("button", { name: /^Make GA-01 .* the next trip$/ }).click();
    await expect(planItems(page).nth(0)).toContainText("GA-01");
    await page.getByRole("button", { name: /^Remove HP-01 .* from the plan$/ }).click();
    await expect(planItems(page)).toHaveCount(2);

    // Saved: a fresh load shows the same order.
    await expect(async () => {
      await page.reload();
      await expect(planItems(page)).toHaveCount(2, { timeout: 1000 });
      await expect(planItems(page).nth(0)).toContainText("GA-01", { timeout: 1000 });
      await expect(planItems(page).nth(1)).toContainText("KL-01", { timeout: 1000 });
    }).toPass();
  });

  test("the map's trip panel adds the selected trip to the plan", async ({ page, context }) => {
    await signIn(context);
    await openMap(page);
    await zone(page, "UP-01").click();
    const panel = page
      .getByRole("heading", { name: catalog.trips.find((t) => t.id === "UP-01")!.name })
      .locator("../../..");
    await panel.getByRole("button", { name: "Add as next trip" }).click();
    await expect(panel.getByText("Next up in your travel plan.")).toBeVisible();

    await page.goto("/plan");
    await expect(planItems(page)).toHaveCount(1);
    await expect(planItems(page).first()).toContainText("UP-01");
  });

  test("trip cards on /trips show which trips are in the plan", async ({ page, context }) => {
    await signIn(context);
    await page.goto("/trips/GA-02");
    await page.getByRole("button", { name: "Add to end of plan" }).click();
    await expect(page.getByText("Next up in your travel plan.")).toBeVisible();
    await page.goto("/trips/GA-01");
    await page.getByRole("button", { name: "Add to end of plan" }).click();
    await expect(page.getByText("Number 2 of 2 in your travel plan.")).toBeVisible();

    await page.goto("/trips?state=Goa");
    const card = (id: string) => page.getByRole("link").filter({ hasText: `${id} · Goa` });
    await expect(card("GA-02")).toContainText("Next in plan");
    await expect(card("GA-01")).toContainText("In plan · #2");
    await expect(card("GA-03")).not.toContainText("In plan");
  });

  test("Surprise me skips done trips, and the pick can go straight into the plan", async ({ page, context }) => {
    await signIn(context);
    const goa = catalog.trips.filter((t) => t.state === "Goa").map((t) => t.id);
    for (const id of goa.slice(1)) {
      await page.goto(`/trips/${id}`);
      await page.getByRole("checkbox", { name: "Trip completed" }).check();
      await expect(page.getByText("Done! It's filled in on your map.")).toBeVisible();
    }

    await page.goto("/trips?state=Goa");
    await page.getByRole("button", { name: "Surprise me" }).click();
    await expect(page).toHaveURL(new RegExp(`/trips/${goa[0]}\?`));
    await page.getByRole("button", { name: "Add as next trip" }).click();
    await expect(page.getByText("Next up in your travel plan.")).toBeVisible();

    await page.goto("/plan");
    await expect(planItems(page)).toHaveCount(1);
    await expect(planItems(page).first()).toContainText(goa[0]!);
  });
});
