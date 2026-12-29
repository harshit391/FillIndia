import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { SignJWT } from "jose";

import catalog from "../../src/features/trips/data/catalog.json" with { type: "json" };
import { E2E_BASE_URL, E2E_SESSION_SECRET } from "./constants";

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
 * Signs this browser in as a brand-new user by setting a session cookie signed
 * with the e2e server's SESSION_SECRET (the same token the Google callback
 * issues). Every test gets its own user, so tests never share progress.
 */
async function signIn(context: BrowserContext, name = "Test Traveller") {
  const id = crypto.randomUUID();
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

test("unknown trips return a 404", async ({ page }) => {
  const response = await page.goto("/trips/ZZ-99");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

for (const path of ["/", "/map", "/trips", "/trips/HP-01", "/sign-in"]) {
  test(`no horizontal overflow on ${path}`, async ({ page }) => {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
