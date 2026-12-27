// What happened, in the app: nothing read yet says how to start; a broken site heads the home and opens
// to its line and the day it broke.
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { ownHostOf } from "../src/core/sections.ts";
import { connectStore } from "../src/shared/storehost.ts";

test("a site that broke heads the home, and opens to the day it broke", async ({ page, request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "No numbers yet" })).toBeVisible();
  // With nothing read, your products are still here to go into.
  await expect(page.getByRole("button", { name: "Strelva" })).toBeVisible();

  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  try {
    const site = ownHostOf((await gtm.truth.architecture("strelva")).nodes);
    expect(site).not.toBeNull();
    await gtm.record.read(Array.from({ length: 40 }, (_, n) => ({ site: site ?? "", source: "Google search", metric: "views", about: "/prices", day: addDays(localDay(), n - 41), value: n < 34 ? 200 + (n % 5) : 12 })));
  } finally {
    await gtm.store.close();
  }
  await page.reload();
  const says = page.getByRole("heading", { level: 1 });
  await expect(says).toHaveText(/Google search views fell 94%/);
  // Down by keyboard: the product, then the page that carried it. Up by Esc, and by Back.
  const row = page.locator("[data-row]").filter({ hasText: "Search down 94%" });
  const rows = await page.locator("[data-row]").count();
  await page.keyboard.press("j");
  for (let n = 1; n < rows && !(await row.evaluate((el) => el === document.activeElement)); n++) await page.keyboard.press("j");
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/in\/strelva$/);
  await page.getByRole("button", { name: /^\/prices/ }).click();
  await expect(page).toHaveURL(/#\/in\/strelva\?at=%2Fprices$/);
  await expect(page.getByRole("navigation", { name: "Where you are" })).toContainText("/prices");
  await expect(says).toHaveText(/fell 94%/);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/#\/in\/strelva$/);
  await expect(page.getByRole("button", { name: /^\/prices/ })).toBeVisible();

  // Picking days narrows to them, from the keyboard too; Esc lets go of the days before it goes up.
  const line = page.getByRole("slider").first();
  await line.focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.getByRole("button", { name: /Clear the days picked/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /Clear the days picked/ })).toHaveCount(0);

  // The box goes to a thing by name, and leaves what you typed for an agent, about where you are.
  await expect(page).toHaveURL(/#\/in\/strelva$/);
  await page.keyboard.press("/");
  await page.keyboard.type("price");
  await expect(page.getByRole("option").first()).toContainText("/prices");
  await page.keyboard.type(" page went quiet, find out why");
  await page.getByRole("option", { name: "Leave it for your agent" }).click();
  await expect(page.getByRole("region", { name: "Being worked on" })).toContainText("price page went quiet, find out why");
});

test("numbers that can't be read say so and offer another try, never a screen that loads forever", async ({ page, request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  await page.route("**/api/products/*/happened*", (r) => r.fulfill({ status: 500, json: { error: "The store is busy." } }));
  await page.goto("/#/in/strelva");
  await expect(page.getByRole("heading", { level: 1, name: "Couldn't read Strelva" })).toBeVisible({ timeout: 20_000 });
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1, name: "Couldn't read your products" })).toBeVisible({ timeout: 20_000 });
  await page.unroute("**/api/products/*/happened*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});
