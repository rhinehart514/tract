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
  await page.goto("/#/p/strelva/s/happened");
  await expect(page.getByText("No numbers yet.")).toBeVisible();

  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  try {
    const site = ownHostOf((await gtm.truth.architecture("strelva")).nodes);
    expect(site).not.toBeNull();
    await gtm.record.read(Array.from({ length: 40 }, (_, n) => ({ site: site ?? "", source: "Google search", metric: "views", about: "/prices", day: addDays(localDay(), n - 41), value: n < 34 ? 200 + (n % 5) : 12 })));
  } finally {
    await gtm.store.close();
  }
  await page.goto("/#/");
  await page.reload();
  await page.getByRole("button", { name: /Google search views fell 94%/ }).click();
  const sheet = page.getByRole("dialog", { name: "What happened" });
  await expect(sheet.getByRole("img", { name: /Search views by day/ })).toBeVisible();
  await expect(sheet.getByText(/a day before, 12 since/)).toBeVisible();
  await expect(page).toHaveURL(/#\/p\/strelva\/s\/happened$/);
});
