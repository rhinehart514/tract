// What happened, in the app: nothing read yet says how to start; a site that broke shows on the
// business the moment its numbers land, and opens to its line, the day it broke and the page that
// carried it.
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { ownHostOf } from "../src/core/hosts.ts";
import { connectStore } from "../src/shared/storehost.ts";

test("a site that broke heads the home, and opens to the day it broke", async ({ page, request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  await page.goto("/#/?at=env%2Fstand");
  const says = page.getByRole("heading", { level: 1 });
  // What the fixture asks for on its own is counted over everything; with nothing read, no calm is claimed.
  await expect(page.getByRole("button", { name: /need(s)? you/ })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Nothing broke");
  await page.getByText("Read numbers your agents already found").click();
  await expect(page.getByText("tract overhear --past")).toBeVisible();
  // With nothing read, your products are still here to go into.
  await expect(page.getByRole("main").getByRole("link", { name: "Strelva", exact: true })).toBeVisible();

  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  try {
    const site = ownHostOf((await gtm.truth.architecture("strelva")).nodes);
    expect(site).not.toBeNull();
    // One day nobody read, too.
    await gtm.record.read(Array.from({ length: 40 }, (_, n) => ({ site: site ?? "", source: "Google search", metric: "views", about: "/prices", day: addDays(localDay(), n - 41), value: n < 34 ? 200 + (n % 5) : 12 })).filter((_, n) => n !== 20));
  } finally {
    await gtm.store.close();
  }
  // It's on screen without anyone reloading.
  await expect(page.getByRole("main")).toContainText(/fell/i, { timeout: 15_000 });
  await expect(page.getByText("tract overhear --past")).toHaveCount(0);

  // Down by keyboard: the business, then the page that carried it. Its result is in words, not only red.
  const product = page.getByRole("main").getByRole("link", { name: "Strelva", exact: true });
  await product.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/in\/strelva$/);
  await expect(says).toContainText("Strelva");
  const record = page.getByRole("region", { name: "On record" });
  await page.goto("/#/in/strelva?at=env%2Fstand");
  await record.getByRole("button", { name: /^Parts of the site/ }).click();
  await record.getByRole("link", { name: "/prices" }).click();
  await expect(page).toHaveURL(/#\/in\/strelva\?at=%2Fprices$/);
  await expect(page.getByRole("navigation", { name: "Where you are" })).toContainText("Strelva");
  await expect(page.getByRole("main")).toContainText(/fell 94%/);

  // The day nobody read is said, and never a nought.
  await page.getByRole("button", { name: "In words, and day by day" }).click();
  const table = page.getByRole("table", { name: /day by day/ });
  await expect(table.getByText("Not read")).toHaveCount(1);
  await expect(page.getByText(/1 day wasn't read/)).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/#\/in\/strelva\?at=env%2Fstand$/);
});

test("days are picked by dragging, from the keyboard, or by their dates", async ({ page, request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  await page.goto("/#/in/strelva?at=%2Fprices");
  const clear = page.getByRole("button", { name: /Clear the days picked/ });
  const line = page.getByRole("slider");
  await line.focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(clear).toBeVisible();
  // What was picked is what an ask would be about.
  await expect(page.getByRole("button", { name: "Stop looking at these days" })).toBeVisible();
  // Escape lets go of the day pointed at, then of the days; it never goes anywhere.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(clear).toHaveCount(0);
  await expect(page).toHaveURL(/#\/in\/strelva\?at=%2Fprices$/);

  await page.getByRole("button", { name: "Pick days" }).click();
  await page.getByLabel("From", { exact: true }).fill(addDays(localDay(), -10));
  await page.getByLabel("to", { exact: true }).fill(addDays(localDay(), -5));
  await expect(clear).toBeVisible();
  await clear.click();

  const box = await line.boundingBox();
  if (!box) throw new Error("no line");
  await page.mouse.move(box.x + box.width * 0.4, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + 60, { steps: 4 });
  await page.mouse.up();
  await expect(clear).toBeVisible();
});

test("numbers that can't be read say so and offer another try, never a calm sentence", async ({ page, request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  await page.route("**/tract/v0/look", (r) => r.fulfill({ status: 500, json: { code: "internal", says: "The store is busy." } }));
  await page.goto("/#/in/strelva?at=env%2Fstand");
  await expect(page.getByRole("main")).toContainText("Can't read how it works: The store is busy.");
  await expect(page.getByRole("main")).not.toContainText("Nothing broke");
  await page.goto("/#/");
  await expect(page.getByRole("status").filter({ hasText: "Can't read your businesses: The store is busy." })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("Nothing needs you");
  await page.goto("/#/?at=env%2Fstand");
  await expect(page.getByRole("main")).toContainText("Can't read your businesses: The store is busy.");
  await page.unroute("**/tract/v0/look");
  // Each pane asks again for itself.
  const again = page.getByRole("button", { name: "Try again" });
  // Others may read again on their own, taking their button away mid-press.
  await expect(async () => {
    if (await again.count()) await again.first().click({ timeout: 1000 });
    await expect(again).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await expect(page.getByRole("main").getByRole("link", { name: "Strelva", exact: true })).toBeVisible();
});
