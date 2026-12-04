// Whole journeys a person takes, end to end against the Strelva fixture and the real server: the
// bet from blank to called, copy from empty to published in the repo, GTMs as pages, frames, ⌘K,
// a number that counts the bet, a file lost and brought back from git, and starting with no agent.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { openDb } from "../src/shared/db.ts";
import { createReadings } from "../src/signal/readings.ts";
import { sql } from "../src/shared/sql.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const cardNamed = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`) });
const fileHas = (text: string | RegExp) => {
  const f = readFileSync(FILE, "utf8");
  return typeof text === "string" ? f.includes(text) : text.test(f);
};

let original = "";
test.beforeAll(async ({ request }) => {
  const r = await request.post("/api/register", { data: { dir: REPO } });
  expect(r.ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
});
// Every journey starts from the same file.
test.beforeEach(async ({ page }) => {
  writeFileSync(FILE, original);
  await page.goto("/#/p/strelva");
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
});
test.afterAll(() => writeFileSync(FILE, original));

test("the bet: written in place, counted by hand, tested longer, killed with a reason", async ({ page }) => {
  await page.mouse.click(700, 120);
  await page.getByLabel("Who will pay").click();
  await page.keyboard.type("agency owners");
  await page.getByLabel("What they pay for").click();
  await page.keyboard.type("$49/mo for owner approval");
  await page.getByLabel("Decision date").click();
  await page.keyboard.type("Jan 15");
  await page.getByLabel("How many must pay").click();
  await page.keyboard.type("10 agencies");
  await page.keyboard.press("Tab");
  await expect.poll(() => fileHas("says: Agency owners pay $49/mo for owner approval"), { timeout: 8000 }).toBe(true);
  // A year-less date is the next one, never 2001.
  expect(fileHas(/by: "?20(2[6-9]|3\d)-01-15/)).toBe(true);

  await page.reload();
  const bet = page.getByRole("region", { name: /^The bet/ });
  await expect(bet).toBeVisible();
  await bet.getByRole("button", { name: /^\+ 1/ }).click();
  await expect.poll(() => fileHas(/count:\n\s+n: 1/), { timeout: 5000 }).toBe(true);
  await expect(page.getByRole("region", { name: "GTMs" }).getByText(/^1 of 10/)).toBeVisible();

  await bet.getByRole("button", { name: /^Test longer/ }).click();
  await expect.poll(() => fileHas("why: Testing 14 more days."), { timeout: 5000 }).toBe(true);

  await bet.getByRole("button", { name: /^Kill it/ }).click();
  await bet.getByLabel("Why you're killing it").fill("Agencies want it free");
  await bet.getByRole("button", { name: "Kill it", exact: true }).click();
  await expect.poll(() => fileHas("stage: killed"), { timeout: 5000 }).toBe(true);
  await expect(bet.getByText("Killed")).toBeVisible();
});

test("copy: written on a card, approved, published into the repo", async ({ page }) => {
  const target = join(REPO, "content", "hero.md");
  rmSync(target, { force: true });
  await cardNamed(page, "Free website check").first().click();
  const panel = page.getByRole("dialog", { name: /Free website check/ });
  await panel.getByRole("button", { name: "Add copy" }).click();
  await page.getByRole("menuitem", { name: "Homepage hero" }).click();
  // The right panel: named after the copy's headline once it has one.
  const copy = page.locator('aside[role="dialog"]');
  await expect(copy.getByRole("tab", { name: "Copy" })).toHaveAttribute("aria-selected", "true");
  await copy.getByLabel("Headline").fill("Know when a client site breaks");
  await copy.getByPlaceholder(/Write it here/).fill("Know the moment a client site breaks. One check, one link.");
  await expect.poll(() => fileHas("Know the moment a client site breaks."), { timeout: 5000 }).toBe(true);
  const approve = copy.getByRole("button", { name: /^(Approve|Yes, approve these words)$/ });
  await expect(approve).toBeEnabled({ timeout: 5000 });
  await approve.click();
  if (await copy.getByRole("button", { name: "Yes, approve these words" }).isVisible()) await copy.getByRole("button", { name: "Yes, approve these words" }).click();
  await expect(copy.getByText(/^Approved/)).toBeVisible({ timeout: 5000 });
  const path = copy.getByPlaceholder(/\.(md|html|tsx?)$/);
  await path.fill("content/hero.md");
  await path.blur();
  await copy.getByRole("button", { name: "Publish" }).click();
  await copy.getByRole("button", { name: /^Yes, write it to/ }).click();
  await expect.poll(() => existsSync(target) && readFileSync(target, "utf8").includes("Know the moment a client site breaks."), { timeout: 5000 }).toBe(true);
  await expect(copy.getByText(/Published to content\/hero\.md/)).toBeVisible();
  rmSync(join(REPO, "content"), { recursive: true, force: true });
});

test("GTMs: a blank one named as it's made, compared, opened, and removed", async ({ page }) => {
  await page.getByRole("button", { name: "New GTM" }).click();
  await page.getByRole("menuitem", { name: /Blank GTM/ }).click();
  const name = page.getByLabel("GTM name");
  await expect(name).toBeFocused();
  await name.fill("Pest pros, packs of 40");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: /^Pest pros, packs of 40, / })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Nothing on this GTM yet.")).toBeVisible();
  await expect.poll(() => fileHas("name: Pest pros, packs of 40"), { timeout: 5000 }).toBe(true);

  await page.getByRole("button", { name: "Compare" }).click();
  const compare = page.getByRole("dialog", { name: /^Compare 2 GTMs/ });
  await expect(compare.getByRole("region")).toHaveCount(2);
  await compare.getByRole("region", { name: "Main" }).getByRole("button", { name: "Open" }).click();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();

  await page.getByRole("button", { name: "More for Pest pros, packs of 40" }).click();
  await page.getByRole("menuitem", { name: /Delete GTM/ }).click();
  await expect(page.getByRole("button", { name: /^Pest pros/ })).toHaveCount(0);
  await expect.poll(() => fileHas("Pest pros, packs of 40"), { timeout: 5000 }).toBe(false);
});

test("frames: draw one around a selection, name it, remove it", async ({ page }) => {
  await cardNamed(page, "Agency owners").first().click();
  await cardNamed(page, "Freelance developers").first().click({ modifiers: ["Shift"] });
  await page.keyboard.press("f");
  const name = page.getByLabel("Frame name");
  await expect(name).toBeFocused();
  await name.fill("Buyers");
  await name.press("Enter");
  await expect.poll(() => fileHas("label: Buyers"), { timeout: 5000 }).toBe(true);
  await expect(page.getByRole("region", { name: "Layers" }).getByText("Buyers")).toBeVisible();
  await page.getByRole("button", { name: /^Frame Buyers/ }).click();
  await page.keyboard.press("Backspace");
  await expect.poll(() => fileHas("label: Buyers"), { timeout: 5000 }).toBe(false);
});

test("⌘K finds a card and opens it", async ({ page }) => {
  await page.mouse.click(700, 120);
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Find anything" });
  await expect(palette).toBeVisible();
  await page.keyboard.type("guides");
  await expect(palette.getByRole("option", { name: /Guides/ }).first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  await expect(page.getByRole("dialog", { name: /^Guides/ })).toBeVisible();
});

test("a number from a connected tool counts the bet by itself", async ({ page, request }) => {
  await request.put("/api/products/strelva/bet", { data: { stage: "testing", says: "Agencies sign up", test: { by: "2027-06-01", pass: "30 sign-ups" }, primary: "", log: [] } });
  const db = sql(openDb(`${RUN_DIR}tract.db`));
  const readings = createReadings(db);
  readings.record({ product: "strelva", nodeId: "waitlist", label: "sign-ups", value: 22, period: "this week", source: "Vercel" });
  await page.reload();
  const bet = page.getByRole("region", { name: /^The bet/ });
  await bet.getByRole("button", { name: "Count it from a tool" }).click();
  await bet.getByRole("button", { name: /^sign-ups · 22/ }).click();
  await expect(bet.getByText(/Counting sign-ups from Vercel, live/)).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("region", { name: "GTMs" }).getByText(/^22 of 30/)).toBeVisible();
  readings.record({ product: "strelva", nodeId: "waitlist", label: "sign-ups", value: 25, period: "this week", source: "Vercel" });
  await page.reload();
  await expect(page.getByRole("region", { name: "GTMs" }).getByText(/^25 of 30/)).toBeVisible();
  db.run("delete from signal_readings where product = 'strelva'");
});

test("a .tract file deleted in a commit comes back from git", async ({ page }) => {
  const git = (...a: string[]) => execFileSync("git", ["-C", REPO, "-c", "user.email=t@t", "-c", "user.name=t", ...a], { stdio: "pipe" });
  git("add", "strelva.tract");
  git("commit", "-q", "--no-verify", "-m", "Keep the GTM in git", "--", "strelva.tract");
  git("rm", "-q", "strelva.tract");
  git("commit", "-q", "--no-verify", "-m", "Move notes into docs");
  try {
    await page.reload();
    await expect(page.getByRole("heading", { name: "Strelva lost its .tract file" })).toBeVisible({ timeout: 8000 });
    await expect(page.getByText("“Move notes into docs”", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Bring it back from git" }).click();
    await expect(cardNamed(page, "Agency owners")).toBeVisible({ timeout: 8000 });
    expect(existsSync(FILE)).toBe(true);
  } finally {
    if (!existsSync(FILE)) writeFileSync(FILE, original);
  }
});

test("without Claude Code, a repo starts blank and gets its first card", async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), "tract-blank-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  await page.goto("/#/p/strelva/s/start");
  await page.getByRole("button", { name: /Somewhere else/ }).click();
  await page.getByPlaceholder(/your-product/).fill(dir);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Start blank" }).click();
  await expect(page.getByRole("button", { name: "Add the first card" })).toBeVisible({ timeout: 8000 });
  await page.getByRole("button", { name: "Add the first card" }).click();
  await expect(page.locator("[data-card]")).toHaveCount(1, { timeout: 5000 });
  rmSync(dir, { recursive: true, force: true });
});

test("coming back after a while: the catch-up pass, then the board", async ({ page, context }) => {
  await context.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("tract:seen:strelva", String(Date.now() - 2 * 86_400_000));
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.reload();
  const pass = page.getByRole("region", { name: "Catch up" });
  await expect(pass).toBeVisible();
  await expect(pass.getByText(/^1 of \d+$/)).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(pass.getByText(/^2 of \d+$/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pass).toBeHidden();
});

test("on a phone: what waits on you is a deck, and See all shows the list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const deck = page.getByRole("region", { name: "Waiting on you" });
  await expect(deck.getByText(/^Needs you · \d+/)).toBeVisible();
  await deck.getByRole("button", { name: "See all" }).click();
  await expect(deck.getByRole("list", { name: /Waiting on you/ })).toBeVisible();
});
