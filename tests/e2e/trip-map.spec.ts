import { expect, test, type Page } from "@playwright/test";

import catalog from "../../src/features/trips/data/catalog.json" with { type: "json" };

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

async function openMap(page: Page) {
  await page.goto("/map");
  // The counter replaces its loading skeleton once progress has loaded.
  await expect(page.getByText(/^\d+ of 407 trips done$/)).toBeVisible();
}

// Each project (desktop/mobile) uses different trips because they share one progress store.
const tripFor = (projectName: string, desktop: string, mobile: string) => (projectName === "mobile" ? mobile : desktop);

test("ticking a trip in the checklist fills its zone and is saved", async ({ page }, info) => {
  const id = tripFor(info.project.name, "KA-02", "KL-03");
  await openMap(page);
  await expect(zone(page, id)).toHaveCSS("fill", WHITE);

  await page.getByRole("searchbox", { name: /search trips/i }).fill(id);
  await page.getByRole("checkbox", { name: new RegExp(id) }).check();

  await expect(zone(page, id)).toHaveCSS("fill", colourOf(id));
  await expect(page.getByText(/^\d+ of 407 trips done$/)).toBeVisible();

  await page.reload();
  await expect(zone(page, id)).toHaveCSS("fill", colourOf(id));
});

test("clicking a zone toggles it, and Undo reverts", async ({ page }, info) => {
  const id = tripFor(info.project.name, "RJ-01", "MP-01");
  await openMap(page);

  await zone(page, id).click();
  await expect(zone(page, id)).toHaveCSS("fill", colourOf(id));
  await expect(page.getByRole("checkbox", { name: "Trip completed" })).toBeChecked();

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(zone(page, id)).toHaveCSS("fill", WHITE);
  await expect(page.getByRole("checkbox", { name: "Trip completed" })).not.toBeChecked();
});

test("the trip page toggle updates the map", async ({ page }, info) => {
  const id = tripFor(info.project.name, "GA-01", "SK-01");
  await page.goto(`/trips/${id}`);
  await page.getByRole("checkbox", { name: "Trip completed" }).check();
  await expect(page.getByText("Done! It's filled in on your map.")).toBeVisible();

  await page.goto("/map");
  await expect(zone(page, id)).toHaveCSS("fill", colourOf(id));
});

test("unknown trips return a 404", async ({ page }) => {
  const response = await page.goto("/trips/ZZ-99");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

for (const path of ["/", "/map", "/trips", "/trips/HP-01"]) {
  test(`no horizontal overflow on ${path}`, async ({ page }) => {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
