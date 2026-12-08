// The bet sentence on a product with no bet: every blank can be filled before anything saves, Tab moves
// between blanks, and the finished bet reads in plain words with its date and stop number.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { history } from "./history.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
const fileHas = (text: string | RegExp) => {
  const f = readFileSync(FILE, "utf8");
  return typeof text === "string" ? f.includes(text) : text.test(f);
};
const sentence = (page: Page) => page.getByRole("region", { name: "Write the bet" });

let original = "";
let kept: Awaited<ReturnType<typeof history.snapshot>> = [];
test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
  kept = await history.snapshot();
});
test.beforeEach(async ({ page }) => {
  writeFileSync(FILE, original);
  await history.restore(kept);
  await page.goto("/#/p/strelva");
  await expect(sentence(page)).toBeVisible();
});
test.afterAll(async () => {
  writeFileSync(FILE, original);
  await history.restore(kept);
});

test("Tab fills every blank before anything saves; Enter on the last one saves the whole bet", async ({ page }) => {
  expect(fileHas(/^ {2}says: \S/m)).toBe(false);
  const s = sentence(page);
  await s.getByLabel("Who will pay").click();
  await page.keyboard.type("agency owners");
  await page.keyboard.press("Tab");
  await expect(s.getByLabel("What they pay for")).toBeFocused();
  await page.keyboard.type("$49/mo for owner approval");
  await page.keyboard.press("Tab");
  await expect(s.getByLabel("Decision date")).toBeFocused();
  await page.keyboard.type("Jan 15");
  await page.keyboard.press("Tab");
  await expect(s.getByLabel("How many must pay")).toBeFocused();
  // Three blanks in, still nothing written: half a bet never lands, and the sentence stays open.
  await page.waitForTimeout(1200);
  expect(fileHas("Agency owners pay")).toBe(false);
  await expect(s.getByLabel("Who will pay")).toHaveText("agency owners");
  await page.keyboard.type("10 agencies");
  await page.keyboard.press("Enter");
  await expect.poll(() => fileHas("says: Agency owners pay $49/mo for owner approval"), { timeout: 8000 }).toBe(true);
  expect(fileHas(/by: "?20(2[6-9]|3\d)-01-15/)).toBe(true);
  expect(fileHas("pass: 10 paying agencies")).toBe(true);

  // The finished bet, in plain words: what, the date, the stop number. None of the counting words yet.
  const bet = page.getByRole("region", { name: /^The bet/ });
  await expect(bet.getByText("Agency owners pay $49/mo for owner approval")).toBeVisible();
  await expect(bet.getByText(/^Stop if fewer than 10 paying agencies by Jan 15\.$/)).toBeVisible();
  await expect(bet.getByText("Nothing counted yet.")).toBeVisible();
  for (const jargon of ["Not counted", "Too early", "It's 0 today", "Keep and scale", "Test longer", "Kill it"]) await expect(bet.getByText(jargon, { exact: false })).toHaveCount(0);
  await expect(sentence(page)).toHaveCount(0);
});

test("leaving the sentence half written saves what's there, and the sentence stays to finish", async ({ page }) => {
  const s = sentence(page);
  await s.getByLabel("Who will pay").click();
  await page.keyboard.type("agency owners");
  // Click away from the whole sentence: that's the save.
  await page.getByRole("tab", { name: "Activity" }).click();
  await page.getByRole("tab", { name: "Claude" }).click();
  await expect.poll(() => fileHas("says: Agency owners"), { timeout: 8000 }).toBe(true);
  await expect(sentence(page).getByLabel("What they pay for")).toBeVisible();
  await expect(page.getByRole("region", { name: /^The bet/ })).toHaveCount(0);
});
