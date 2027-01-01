// Somebody's first time (docs/adr/0062): their projects are already there, each drawn with the one thing
// between it and money, before anything is asked. This slot's made-up computer has six of them.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";

test.describe.configure({ mode: "serial" });
const home = `${RUN_DIR}home/`;
const list = (page: Page) => page.getByRole("navigation", { name: "Projects on this computer" });
const clean = async (page: Page) => {
  // Read once it has arrived: halfway in, everything is faint.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => [v.id, v.nodes[0]?.html])).toEqual([]);
};

test("opens on three of their projects, each drawn, with nothing asked", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Three of your projects, closest to money first");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText("Stripe is in it, and no price could be found.");
  await expect(page.getByRole("img", { name: /^Tinybatch as a business/ })).toBeVisible();
  for (const name of ["Tinybatch", "Shiftboard", "Plotpoint"]) await expect(list(page).getByRole("button", { name })).toBeVisible();
  await expect(list(page).getByRole("button", { name: "Fern notes" })).toBeHidden();
  // Each thing found names the file that says so.
  await expect(page.getByText("tinybatch-api/package.json")).toBeVisible();
  await clean(page);

  await page.keyboard.press("j");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText("It says $19/month, with no way to pay it.");
  await page.keyboard.press("k");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText("Stripe is in it, and no price could be found.");
  expect(existsSync(`${home}Projects/tinybatch-web/tinybatch.tract`)).toBe(false);
  expect(errors).toEqual([]);
});

test("its tools wear their own logos, kept here, with a gap where one is missing", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (r) => /^(https?:)\/\/(?!127\.0\.0\.1|localhost)/.test(r.url()) && outside.push(r.url()));
  await page.goto("/");
  const one = page.getByRole("region", { name: "Tinybatch", exact: true });
  await expect(one.locator("[data-stop=pays] [data-logo=stripe] img")).toBeVisible();
  await expect(one.locator("[data-stop=counted] [data-logo=vercel] img")).toBeVisible();
  await expect(one.locator("[data-stop=price]")).toContainText("Not found");
  // In the picture too: who takes the money is on the money.
  await expect(one.locator("[data-part=money] [data-logo=stripe]")).toBeVisible();
  expect(await page.locator("img").evaluateAll((all) => (all as HTMLImageElement[]).filter((i) => !i.complete || !i.naturalWidth).length)).toBe(0);
  await list(page).getByRole("button", { name: "Shiftboard" }).click();
  await expect(page.getByText("shiftboard.cafe, on Vercel")).toBeVisible();
  await expect(page.locator("[data-stop=pays]")).toContainText("Not found");
  expect(outside).toEqual([]);
});

test("one that's not a business goes, and comes back when asked", async ({ page }) => {
  await page.goto("/");
  await list(page).getByText("More on this computer").click();
  await list(page).getByRole("button", { name: "Rename photos" }).click();
  await page.getByRole("button", { name: "Not a business" }).click();
  await expect(list(page).getByRole("button", { name: "Rename photos" })).toBeHidden();
  await page.reload();
  await list(page).getByText("Not a business").click();
  await expect(list(page).getByText("Rename photos")).toBeVisible();
  await list(page).getByRole("button", { name: "Put back" }).click();
  await expect(list(page).getByText("Not a business")).toBeHidden();
});

test("on a phone the three are first, and the page is no wider than it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Plotpoint" })).toBeInViewport();
  await page.getByRole("button", { name: "Shiftboard" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText("It says $19/month, with no way to pay it.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await clean(page);
});

test("brought in, it opens as the business it was drawn as, with one thing to do", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Bring it in" }).click();
  await expect(page.getByRole("group", { name: "Tinybatch, how it runs" })).toBeVisible();
  await expect(page.getByText("Stripe is in it, and no price could be found.")).toBeVisible();
  await expect(page.getByText("What does Tinybatch sell")).toBeHidden();
  const ready = page.getByRole("region", { name: "Ready for you" });
  await expect(ready.getByRole("heading")).toHaveText("Write the price where buyers see it");
  await ready.getByRole("button", { name: "Have it done" }).click();
  await expect(ready).toBeHidden();
  expect(existsSync(`${home}Projects/tinybatch-web/tinybatch.tract`)).toBe(true);
});

test("one begun since is offered on Home once, and a no is kept", async ({ page }) => {
  await page.goto("/");
  const fresh = page.getByRole("region", { name: "New on this computer" });
  await expect(fresh.getByRole("link", { name: "Plotpoint" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your businesses" })).toContainText("Stripe is in it, and no price could be found.");
  await clean(page);
  await fresh.getByRole("link", { name: "Plotpoint" }).click();
  await expect(page.getByRole("region", { name: "Plotpoint", exact: true }).getByRole("heading")).toHaveText("RevenueCat is in it, and nothing shows it's in a store yet.");
  await page.goBack();
  await fresh.getByRole("button", { name: "Plotpoint isn't a business" }).click();
  await expect(fresh).toBeHidden();
  await page.reload();
  await expect(page.getByRole("link", { name: /More on this computer/ })).toBeVisible();
  await expect(fresh).toBeHidden();
});

test("a project begun while it's open turns up when they come back to it", async ({ page }) => {
  await page.goto("/#/found");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  mkdirSync(`${home}code/latecomer`, { recursive: true });
  writeFileSync(`${home}code/latecomer/index.html`, "<title>Latecomer</title>");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("Latecomer").first()).toBeAttached();
});
