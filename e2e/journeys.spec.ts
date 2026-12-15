// Whole journeys a person takes, end to end against the Strelva fixture and the real server: the
// bet from blank to called, copy from empty to published in the repo, GTMs as pages, frames, ⌘K,
// a number that counts the bet, a file lost and brought back from git, and starting with no agent.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import type { Architecture, ArchNode } from "../src/core/types.ts";
import { createReadings } from "../src/signal/readings.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
// The same store the server uses, reached through the host that owns it (one owner per folder).
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });
const FILE = `${REPO}/strelva.tract`;
// The bet is a widget on the board; its detail opens in the Claude tab.
const openBet = async (page: Page) => {
  await page.locator('[data-card="w:bet"]').click();
  return page.getByRole("region", { name: /^The bet/ });
};
const cardNamed = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`) });
// The GTMs open from the GTM's name in the top bar; what needs a look, from the one pill beside Find.
// A ⌘K command, run by name: Compare, Replay, checkpoints and (with one GTM) the GTMs list live there.
const command = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
};
// The GTM's name shows in the top bar once there are two; with one, ⌘K opens the list.
const gtms = async (page: Page) => {
  const list = page.getByRole("region", { name: "GTMs" });
  if (await list.isVisible()) return list;
  const menu = page.getByRole("button", { name: /GTMs$/ });
  if (await menu.isVisible()) await menu.click();
  else await command(page, "GTMs:");
  return list;
};
const look = (page: Page) => page.getByRole("button", { name: /^To look at:/ }).click();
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
  // These journeys are on the Map, the board of strategy cards; a product opens on its real things.
  await page.addInitScript(() => localStorage.setItem("tract:view", "map"));
  writeFileSync(FILE, original);
  await page.goto("/#/p/strelva");
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
});
test.afterAll(() => writeFileSync(FILE, original));

test("the bet: written in place, counted by hand, tested longer, killed with a reason", async ({ page }) => {
  await page.mouse.click(700, 120);
  // The bet opens when you ask for it: its suggestion in the thread.
  // The thread's suggestion, under the waiting list's row of the same name.
  await page.getByRole("button", { name: "Write the bet" }).last().click();
  await page.getByLabel("Who", { exact: true }).click();
  await page.keyboard.type("agency owners");
  await page.getByLabel("What", { exact: true }).click();
  await page.keyboard.type("$49/mo for owner approval");
  await page.getByLabel("Decision date").click();
  await page.keyboard.type("Jan 15");
  await page.getByLabel("How many", { exact: true }).click();
  await page.keyboard.type("10 agencies");
  await page.keyboard.press("Tab");
  await expect.poll(() => fileHas("says: Agency owners pay $49/mo for owner approval"), { timeout: 8000 }).toBe(true);
  // A year-less date is the next one, never 2001.
  // (Its own save, a moment after the words: wait for it the same way.)
  await expect.poll(() => fileHas(/by: "?20(2[6-9]|3\d)-01-15/), { timeout: 8000 }).toBe(true);
  // A checkpoint on the way: fewer than 3 by Jan 5, stop early. The written bet shows as its card; open it to change it.
  await page.getByRole("region", { name: /^The bet/ }).getByRole("button", { name: /fewer, and it stops/ }).click();
  await page.getByLabel("Checkpoint count").click();
  await page.keyboard.type("3");
  await page.getByLabel("Checkpoint date").click();
  await page.keyboard.type("Jan 5");
  await page.keyboard.press("Tab");
  await expect.poll(() => fileHas(/checkpoints:\n\s+- by: "?20\d\d-01-05"?\n\s+atLeast: 3/), { timeout: 8000 }).toBe(true);

  await page.reload();
  const bet = await openBet(page);
  await expect(bet).toBeVisible();
  await expect(bet.getByText("Next check: at least 3 by Jan 5, or stop.")).toBeVisible();
  await bet.getByRole("button", { name: /^\+ 1/ }).click();
  await expect.poll(() => fileHas(/count:\n\s+n: 1/), { timeout: 5000 }).toBe(true);
  await expect((await gtms(page)).getByText(/^1 of 10/)).toBeVisible();
  await page.keyboard.press("Escape");
  // Saving a count keeps the checkpoint.
  expect(fileHas("atLeast: 3")).toBe(true);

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
  await page.getByRole("region", { name: "Picked: Free website check" }).getByRole("button", { name: "Details" }).click();
  const panel = page.getByRole("complementary", { name: /Free website check/ });
  await panel.getByRole("button", { name: "Add copy" }).click();
  await page.getByRole("menuitem", { name: "Homepage hero" }).click();
  // The right panel: named after the copy's headline once it has one.
  const copy = page.locator("aside[data-canvas-panel]");
  await expect(copy.getByLabel("Headline")).toBeVisible();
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
  await gtms(page);
  await page.getByRole("button", { name: "New GTM" }).click();
  await page.getByRole("menuitem", { name: /Blank GTM/ }).click();
  const name = page.getByLabel("GTM name");
  await expect(name).toBeFocused();
  await name.fill("Pest pros, packs of 40");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: /^Pest pros, packs of 40, / })).toHaveAttribute("aria-current", "page");
  await expect(cardNamed(page, "Agency owners")).toHaveCount(0);
  await expect.poll(() => fileHas("name: Pest pros, packs of 40"), { timeout: 5000 }).toBe(true);

  await command(page, "Compare GTMs");
  const compare = page.getByRole("dialog", { name: /^Compare main and 1 branch/ });
  await expect(compare.getByRole("region")).toHaveCount(2);
  await compare.getByRole("region", { name: "Main" }).getByRole("button", { name: "Open" }).click();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();

  await gtms(page);
  await page.getByRole("button", { name: "More for Pest pros, packs of 40" }).click();
  await page.getByRole("menuitem", { name: /Delete GTM/ }).click();
  // Gone from the list at once, held with Undo: Undo brings it back and nothing was deleted.
  await expect(page.getByRole("button", { name: /^Pest pros/ })).toHaveCount(0);
  const notes = page.getByRole("region", { name: "Notifications" });
  await expect(notes.getByText("Deleted “Pest pros, packs of 40”")).toBeVisible();
  await notes.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Pest pros/ })).toHaveCount(1);
  expect(fileHas("Pest pros, packs of 40")).toBe(true);
  // Deleted for real once the hold ends. (Undo in the toast closed the list: open it again.)
  await expect(page.getByRole("region", { name: "GTMs" })).toHaveCount(0);
  await gtms(page);
  await page.getByRole("button", { name: "More for Pest pros, packs of 40" }).click();
  await page.getByRole("menuitem", { name: /Delete GTM/ }).click();
  await expect(page.getByRole("button", { name: /^Pest pros/ })).toHaveCount(0);
  await expect.poll(() => fileHas("Pest pros, packs of 40"), { timeout: 12000 }).toBe(false);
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
  // The layers float over the Map when you ask for them.
  await page.getByRole("button", { name: "Layers", exact: true }).click();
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
  await expect(page.getByRole("complementary", { name: /^Guides/ })).toBeVisible();
});

test("a number from a connected tool counts the bet by itself", async ({ page, request }) => {
  await request.put("/api/products/strelva/bet", { data: { stage: "testing", says: "Agencies sign up", test: { by: "2027-06-01", pass: "30 sign-ups" }, primary: "", log: [] } });
  const db = await storeOf();
  const readings = createReadings(db);
  await readings.record({ product: "strelva", nodeId: "waitlist", label: "sign-ups", value: 22, period: "this week", source: "Vercel" });
  await page.reload();
  const bet = await openBet(page);
  await bet.getByRole("button", { name: "Count it from a tool" }).click();
  await bet.getByRole("button", { name: /^sign-ups · 22/ }).click();
  await expect(bet.getByText(/Counting sign-ups from Vercel, live/)).toBeVisible({ timeout: 5000 });
  await expect((await gtms(page)).getByText(/^22 of 30/)).toBeVisible();
  await readings.record({ product: "strelva", nodeId: "waitlist", label: "sign-ups", value: 25, period: "this week", source: "Vercel" });
  await page.reload();
  await expect((await gtms(page)).getByText(/^25 of 30/)).toBeVisible();
  await db.run("delete from signal_readings where product = 'strelva'");
  await db.close();
});

test("a bet nothing has counted can be counted as 0 today, then set to any number", async ({ page, request }) => {
  await request.put("/api/products/strelva/bet", { data: { stage: "testing", says: "Agencies pay", test: { by: "2027-06-01", pass: "10 agencies" }, primary: "Paying agencies", log: [] } });
  // Groups of alike decisions across products opened: strelva's own, wherever they sit.
  type D = { product: string; kind: string; group?: D[] };
  const decisions = async () => ((await (await request.get("/api/portfolio")).json()) as { decisions: D[] }).decisions.flatMap((d) => d.group ?? [d]).filter((d) => d.product === "strelva").map((d) => d.kind);
  expect(await decisions()).toContain("count");
  await page.reload();
  const bet = await openBet(page);
  await expect(bet.getByText("Not counted")).toBeVisible();
  // Counting zero is a count: the decision goes, and the chance math has a start.
  await bet.getByRole("button", { name: "It's 0 today" }).click();
  await expect.poll(() => fileHas(/count:\s*\n\s*n: 0/), { timeout: 5000 }).toBe(true);
  await expect(bet.getByText("Not counted")).toBeHidden();
  await expect(bet.getByText(/^0$/)).toBeVisible();
  expect(await decisions()).not.toContain("count");
  // Any count, typed in.
  await bet.getByRole("button", { name: "Set the count" }).click();
  await bet.getByLabel("The count today").fill("4");
  await bet.getByLabel("The count today").press("Enter");
  await expect.poll(() => fileHas(/count:\s*\n\s*n: 4/), { timeout: 5000 }).toBe(true);
  await expect(bet.getByText(/^4$/)).toBeVisible();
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
  // Or start from one of three cards most GTMs begin with.
  await page.getByRole("button", { name: "Who you sell to" }).click();
  await expect(page.locator("[data-card]")).toHaveCount(1, { timeout: 5000 });
  // It opens named and ready to rename; Enter keeps the name.
  await page.keyboard.press("Enter");
  await expect(cardNamed(page, "Who you sell to")).toBeVisible();
  rmSync(dir, { recursive: true, force: true });
});

test("coming back after a while: the catch-up pass until you finish it, then the board", async ({ page, context }) => {
  // Something happened while you were away: a new number. (Claude's changes are in the thread, not the tour.)
  const db = await storeOf();
  await createReadings(db).record({ product: "strelva", nodeId: "waitlist", label: "sign-ups", value: 12, period: "this week", source: "Vercel" });
  await context.addInitScript(() => {
    localStorage.setItem("tract:view", "map");
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("tract:seen:strelva", String(Date.now() - 2 * 86_400_000));
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.reload();
  const pass = page.getByRole("region", { name: "Catch up" });
  await expect(pass).toBeVisible();
  await expect(pass.getByText(/^1 of \d+$/)).toBeVisible();
  // Leaving before it's done (a reload here) doesn't count as having looked: it's still there.
  await page.reload();
  await expect(pass).toBeVisible();
  // It walks what happened while you were away; what waits on you stays in the pill.
  await expect(pass.getByText("Waiting on you")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(pass).toBeHidden();
  // Finished, it marks the time: back within the hour goes straight to the board.
  await page.reload();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
  await expect(pass).toBeHidden();
  await db.run("delete from signal_readings where product = 'strelva'");
  await db.close();
});

test("the app opens on the portfolio home: one count, ranked decisions, rows that open products, Back comes home", async ({ page, request }) => {
  const state = (await (await request.get("/api/state")).json()) as { products: { id: string; waiting: number }[] };
  const total = state.products.reduce((n, p) => n + p.waiting, 0);
  await page.goto("/");
  await expect(page).toHaveURL(/#\/$/);
  // One count: the home's heading says what the product menu's numbers add up to.
  await expect(page.getByRole("heading", { level: 2, name: total ? new RegExp(`^${total} things? waiting on you$`) : "Nothing waits on you" })).toBeVisible();
  const decisions = page.getByRole("list", { name: "Decisions, first things first" });
  await expect(decisions.getByRole("listitem").first()).toBeVisible();
  // A product's row opens its board; Back comes home.
  await page.getByRole("table").getByRole("button", { name: "Strelva", exact: true }).click();
  await expect(page).toHaveURL(/#\/p\/strelva$/);
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("list", { name: "Decisions, first things first" })).toBeVisible();
  // The product menu goes home too, with the same count.
  await page.goto("/#/p/strelva");
  await page.getByRole("button", { name: "Strelva" }).first().click();
  const home = page.getByRole("menuitem", { name: /Portfolio/ });
  if (total) await expect(home).toContainText(String(total));
  await home.click();
  await expect(page).toHaveURL(/#\/$/);
  // J moves to the next decision; Enter acts on it, on its product's board when it needs one.
  const second = decisions.getByRole("listitem").nth(1);
  if (await second.count()) {
    await page.keyboard.press("j");
    await expect(second).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("k");
  }
  const first = decisions.getByRole("listitem").first();
  await expect(first).toHaveAttribute("aria-current", "true");
  const name = (await first.getByRole("button").first().textContent()) ?? "";
  const id = state.products.find((p) => p.id === name.toLowerCase())?.id ?? "";
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`#/p/${id || "[^/]+"}$`));
});

test("deep links still open a product and its card, not the home", async ({ page }) => {
  await page.goto("/#/p/strelva/b/agency-owners");
  await expect(cardNamed(page, "Agency owners")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/#\/p\/strelva\/b\/agency-owners$/);
});

test("on a phone the home is the decisions as cards, then the products", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByText(/^\d+ waiting on you · \d+ products?$/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Decisions, first things first" }).getByRole("button").first()).toBeVisible();
  await page.getByRole("list", { name: "Products" }).getByRole("button", { name: /Strelva/ }).click();
  await expect(page).toHaveURL(/#\/p\/strelva$/);
  await expect(page.getByRole("button", { name: /^Portfolio/ })).toBeVisible();
});

test("on a phone: what waits on you is a deck, and See all shows the list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const deck = page.getByRole("region", { name: "Waiting on you" });
  await expect(deck.getByText(/^Waiting on you · \d+/)).toBeVisible();
  // The deck's count is the product tab's: one list, one number.
  const n = Number(/· (\d+)/.exec((await deck.getByText(/^Waiting on you/).textContent()) ?? "")?.[1] ?? -1);
  await expect(page.getByRole("navigation", { name: "Products" }).getByRole("button", { name: /^Strelva/ }).getByLabel(`${n} waiting on you`)).toBeVisible();
  await deck.getByRole("button", { name: "See all" }).click();
  await expect(deck.getByRole("list", { name: /Waiting on you/ })).toBeVisible();
});

test("the selection bar says what a selected card can do, and right-click says the rest", async ({ page }) => {
  await cardNamed(page, "Vercel partner directory").first().click();
  const bar = page.getByRole("toolbar", { name: "Selection" });
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: /Ask Claude/ }).click();
  await expect(page.locator("#bar-ask")).toBeFocused();
  await cardNamed(page, "Vercel partner directory").first().click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Vercel partner directory" });
  await expect(menu).toBeVisible();
  const saved = page.waitForResponse((r) => r.request().method() === "PUT");
  await menu.getByRole("menuitem", { name: /^Delete/ }).click();
  await expect(menu).toBeHidden();
  await expect(cardNamed(page, "Vercel partner directory")).toHaveCount(0);
  // Saved: gone after a reload too (the file keeps it only in history, for undo).
  await saved;
  await page.reload();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
  await expect(cardNamed(page, "Vercel partner directory")).toHaveCount(0);
});

test("a card from Claude offers Keep and Undo over it, and the hint says the keys", async ({ page }) => {
  writeFileSync(FILE, original.replace(/\n {4}settled: true/g, ""));
  await expect(page.getByRole("note").filter({ hasText: "Tab keeps" })).toBeVisible({ timeout: 5000 });
  await cardNamed(page, "Change receipt").first().click();
  const bar = page.getByRole("toolbar", { name: "Selection" });
  await expect(bar.getByText("From Claude")).toBeVisible();
  await bar.getByRole("button", { name: /^Keep/ }).click();
  await expect.poll(() => fileHas("settled: true"), { timeout: 5000 }).toBe(true);
  await expect(page.getByRole("note").filter({ hasText: "Tab keeps" })).toBeHidden();
});

test("the board's own menu tidies it into frames, then shows each frame's totals", async ({ page }) => {
  await page.mouse.click(1000, 800, { button: "right" });
  const menu = page.getByRole("menu", { name: "The board" });
  await menu.getByRole("menuitem", { name: "Tidy into frames" }).click();
  await expect.poll(() => fileHas("frames:"), { timeout: 5000 }).toBe(true);
  await page.mouse.click(1000, 800, { button: "right" });
  await page.getByRole("menuitem", { name: /Overview/ }).click();
  await expect(page.getByText(/^\d+ cards?$/).first()).toBeVisible({ timeout: 5000 });
});

test("what waits on you reads in a few words: one row a line in the rail, no second checklist", async ({ page }) => {
  const inbox = page.getByRole("region", { name: "Waiting on you" });
  await expect(inbox).toBeVisible();
  // Start here owns the first steps: the rail leads with what waits, nothing else.
  await expect(page.getByRole("region", { name: "Getting started" })).toBeHidden();
  // Every row is a short label, never a quoted fact or a file path.
  const rows = await inbox.getByRole("listitem").allInnerTexts();
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.split(/\s+/).length, row).toBeLessThanOrEqual(12);
    expect(row, row).not.toMatch(/\.(ts|tsx|md)\b|“.+”.+“/);
  }
});

test("an agent's run from any harness lands live: the run, the feed, a number that dropped, kept as one", async ({ page }) => {
  // Codex on tract mcp, in another process: the same database, the real tools.
  const gtm = await createGtm(await storeOf());
  type Tool = { handler: (a: unknown) => Promise<{ content: { text: string }[] }> };
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const call = async (name: string, args: Record<string, unknown>) => (tools[name] as Tool).handler(args);
  const surface = (id: string, label: string, y: number): ArchNode => ({ id, kind: "surface", surface: "machine", label, status: "idea", at: [700, y] });
  const plus = async (...n: ArchNode[]): Promise<Architecture> => {
    const a = await gtm.truth.architecture("strelva");
    return { ...a, nodes: [...a.nodes, ...n] };
  };
  try {
    await gtm.observe("strelva", "you");
    await call("begin_run", { product: "strelva", prompt: "make agents the front door", agent: "Codex" });
    await call("save_checkpoint", { product: "strelva", name: "Before agents", agent: "Codex" });
    await call("propose_architecture", { product: "strelva", description: "a", architecture: await plus(surface("mcp-tool", "Website check as an MCP tool", 900)), agent: "Codex" });
    await call("propose_architecture", { product: "strelva", description: "b", architecture: await plus(surface("receipt", "Change receipt", 1000)), agent: "Codex" });
    await gtm.readings.record({ product: "strelva", nodeId: "waitlist", label: "sign-ups", value: 41, period: "this week", source: "Vercel" });
    await gtm.readings.record({ product: "strelva", nodeId: "waitlist", label: "sign-ups", value: 22, period: "this week", source: "Vercel" });

    // It shows without a reload: the numbers strip flags the drop (41 to 22 is more than chance) and says which change came before it.
    await expect(page.getByRole("region", { name: "Numbers" }).getByText(/down 46%, after Codex's change/)).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole("button", { name: /^To look at:/ })).toBeVisible();
    await page.getByRole("button", { name: /Activity · 1/ }).click();
    const run = page.getByRole("article", { name: "Run by Codex" });
    await expect(run.getByText("“make agents the front door”")).toBeVisible();
    await expect(run.getByText("Added 2")).toBeVisible();
    await expect(page.getByRole("region", { name: "Every write" }).getByText(/added “Change receipt”/)).toBeVisible();
    // Checkpoints aren't in the default panel: ⌘K brings them in.
    await command(page, "Checkpoints");
    await expect(page.getByRole("region", { name: "Checkpoints" }).getByText("Before agents")).toBeVisible();
    // Kept as one: both changes in the run settle.
    await run.getByRole("button", { name: "Keep the run" }).click();
    await expect.poll(() => (readFileSync(FILE, "utf8").match(/settled: true/g) ?? []).length, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
    await expect(run).toBeHidden();
  } finally {
    for (const t of ["activity", "agent_runs", "checkpoints", "product_settings", "signal_readings"]) await gtm.store.run(`delete from ${t} where product = 'strelva'`);
    await gtm.close();
  }
});

test("replay steps through the day read-only; checks list what to fix; the trust switch is the person's", async ({ page }) => {
  await cardNamed(page, "Agency owners").first().click();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  // Two edits of yours make a day to replay.
  await page.mouse.click(700, 120);
  await cardNamed(page, "Guides").first().click();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => fileHas(/id: guides[\s\S]*?at:\n\s+- \d+/), { timeout: 5000 }).toBe(true);
  await page.getByRole("button", { name: /^Activity/ }).click();
  await expect(page.getByRole("region", { name: "Every write" }).getByText(/moved “Guides”/)).toBeVisible({ timeout: 5000 });
  await command(page, "Replay today");
  const replay = page.getByRole("region", { name: "Replay" });
  await expect(replay).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(replay.getByText(/^\d+ of \d+$/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(replay).toBeHidden();

  await look(page);
  const checks = page.getByRole("dialog", { name: "To look at" });
  await expect(checks.getByRole("region", { name: "Checks" })).toBeVisible();
  // The missing bet is said once, as what waits on you in the rail, not again as a check.
  await expect(checks.getByText("No bet written")).toBeHidden();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Back to Claude" }).click();
  await expect(page.getByRole("region", { name: "Waiting on you" }).getByText("Write the bet")).toBeVisible();
  await page.getByRole("button", { name: /^Activity/ }).click();

  const trust = page.getByRole("switch", { name: "Keep agents' board changes as they land" });
  await expect(trust).not.toBeChecked();
  await trust.click();
  await expect(trust).toBeChecked();
  await trust.click();
  await expect(trust).not.toBeChecked();
  const db = await storeOf();
  for (const t of ["activity", "agent_runs", "checkpoints", "product_settings"]) await db.run(`delete from ${t} where product = 'strelva'`);
  await db.close();
});

test("results come back by ref: on the copy's chip, in the catch-up, and a pull from the bet says what it needs", async ({ page, context }) => {
  // Copy on the strelva.com card went out; an agent with Stripe and Vercel recorded what came back.
  const gtm = await createGtm(await storeOf());
  await gtm.truth.setBet("strelva", { stage: "testing", says: "Agencies buy the kit", test: { by: "2027-01-15", pass: "10 kits" }, primary: "Kits sold", log: [{ on: "2026-12-01", stage: "testing", why: "Started" }] });
  await gtm.assets.save("strelva", "kit-post", { kind: "post", card: "home", title: "Agency kit", body: "The agency kit: https://buy.stripe.com/test_kit" });
  await gtm.assets.approve("strelva", "kit-post", (await gtm.assets.list("strelva")).find((a) => a.id === "kit-post")?.hash ?? "", "Testing results");
  await gtm.assets.deliver("strelva", "kit-post", "copied");
  const rec = async (kind: "visit" | "payment", value: number, currency: string | null, sourceRef: string) => (await gtm.recordOutcome({ product: "strelva", ref: "kit-post", kind, value, currency, observedAt: "2026-12-05", source: currency ? "Stripe" : "Vercel", sourceRef, createdBy: "claude" }));
  await rec("visit", 31, null, "e2e-v1");
  await rec("payment", 49, "USD", "e2e-cs1");
  await rec("payment", 49, "USD", "e2e-cs2");
  try {
    // Away for two days: the catch-up has a step for what came back.
    await context.addInitScript(() => {
      localStorage.setItem("tract:view", "map");
    localStorage.setItem("tract:view", "map");
      if (!sessionStorage.getItem("seeded-results")) {
        localStorage.setItem("tract:seen:strelva", String(Date.now() - 2 * 86_400_000));
        sessionStorage.setItem("seeded-results", "1");
      }
    });
    await page.reload();
    const pass = page.getByRole("region", { name: "Catch up" });
    await expect(pass).toBeVisible();
    for (let i = 0; i < 10 && !(await pass.getByText("Results came back").isVisible()); i++) await page.keyboard.press("ArrowRight");
    await expect(pass.getByText(/2 payments \(\$98\) · 31 visits came back on strelva\.com since/)).toBeVisible();
    await page.keyboard.press("Escape");

    // The copy's chip says it in one quiet line; the bet counts the payments.
    await expect(page.getByRole("button", { name: /^Agency kit/ }).first()).toContainText("31 visits · $98");
    const bet = await openBet(page);
    await expect(bet.getByText("From 2 payments that came back from your links")).toBeVisible();
    await expect(bet.getByText("Not pulled yet")).toBeVisible();
    // No agent on this server: pulling says so instead of pretending.
    await bet.getByRole("button", { name: "Pull results now" }).click();
    await expect(bet.getByText(/Pulling results needs Claude Code/)).toBeVisible();
  } finally {
    for (const t of ["signal_outcomes", "signal_pulls", "activity"]) await gtm.store.run(`delete from ${t} where product = 'strelva'`);
    await gtm.close();
  }
});

test("a change to the product's code an agent proposes waits on the person, who prepares it or lets it go", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  type Tool = { handler: (a: unknown) => Promise<unknown> };
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  try {
    await (tools.propose_code_change as Tool).handler({ product: "strelva", title: "Carry ?ref= through signup", change: "Keep the landing page's ref through the signup form into the account record.", why: "No signup can be traced to a reply today. The bet counts signups.", agent: "claude" });
    // It lands live in the Inbox, and opens as one decision with the person's two choices.
    const inbox = page.getByRole("region", { name: "Waiting on you" });
    await inbox.getByRole("button", { name: /^Carry \?ref= through signup/ }).click({ timeout: 8000 });
    const panel = page.getByRole("complementary", { name: "Waiting on you" });
    await expect(panel.getByText(/merging it is your yes/)).toBeVisible();
    // Without Claude Code it says so plainly, and nothing changes.
    await panel.getByRole("button", { name: "Prepare the pull request" }).click();
    await expect(panel.getByRole("alert")).toHaveText("Changing the product needs Claude Code on this computer.");
    await panel.getByRole("button", { name: "Let it go" }).click();
    await expect(panel).toBeHidden({ timeout: 5000 });
    await expect(inbox.getByRole("button", { name: /Change the product/ })).toBeHidden();
  } finally {
    await gtm.store.run("delete from code_changes where product = 'strelva'");
    for (const t of ["activity", "agent_runs", "runs"]) await gtm.store.run(`delete from ${t} where product = 'strelva'`);
    await gtm.close();
  }
});

test("the board reads at a glance: what's wrong sits on its card, a card says what to do with it, a buyer's route lights up, and G keeps only what blocks the bet", async ({ page }) => {
  // A check about many cards ("7 live cards have no number") stays off any one card's corner.
  await expect(page.getByRole("img", { name: /live cards have no number/ })).toHaveCount(0);
  // Pointing at a card floats what it's for; its own links come forward.
  await cardNamed(page, "Agency owners").first().hover();
  const quick = page.getByRole("toolbar", { name: "Quick actions: Agency owners" });
  await expect(quick).toBeVisible();
  await quick.getByRole("button", { name: /^Follow/ }).click();
  const following = page.getByRole("status").filter({ hasText: "Following Agency owners" });
  await expect(following).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(following).toBeHidden();
  // The lens: only what blocks the bet stays bright, listed with why.
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await expect(page.getByRole("dialog", { name: /blocks the bet/ })).toBeVisible();
  await page.keyboard.press("g");
  await expect(page.getByRole("dialog", { name: /blocks the bet/ })).toBeHidden();
});

test("a post goes out in one click: approved, opened on X with its ref, then marked as out", async ({ page, context }) => {
  const gtm = await createGtm(await storeOf());
  try {
    await gtm.assets.save("strelva", "launch-note", { kind: "post", card: "home", title: "Launch note", body: "Client sites, checked before they break: https://strelva.com/check" });
    // X and Bluesky are never reached from a test: the window that opens gets an empty page.
    await context.route(/^https:\/\/(x\.com|bsky\.app)\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>compose</title>" }));
    await page.reload();
    await page.getByRole("button", { name: /^Launch note/ }).first().click();
    const copy = page.locator("aside[data-canvas-panel]");
    const open = copy.getByRole("button", { name: /^(Yes, )?[Aa]pprove and open X$/ });
    await expect(open).toBeEnabled({ timeout: 5000 });
    // A check the person vouches for asks once more, in the same button.
    const popup = context.waitForEvent("page");
    await open.click();
    const yes = copy.getByRole("button", { name: "Yes, approve and open X" });
    await Promise.race([popup, yes.waitFor({ timeout: 3000 }).then(() => yes.click(), () => undefined)]);
    const x = await popup;
    await expect.poll(() => decodeURIComponent(x.url())).toMatch(/x\.com\/intent\/post\?text=.*strelva\.com\/check\?ref=launch-note/);
    await x.close();
    const out = copy.getByRole("group", { name: "Did it go out" });
    await expect(out.getByText("Posted it on X?")).toBeVisible();
    await out.getByRole("button", { name: "Yes, it's out" }).click();
    await expect.poll(async () => (await gtm.assets.list("strelva")).find((a) => a.id === "launch-note")?.delivered?.via, { timeout: 5000 }).toBe("copied");
    await expect(copy.getByText(/^(Sent|Posted)/).first()).toBeVisible();
  } finally {
    await gtm.assets.remove("strelva", "launch-note").catch(() => undefined);
    await gtm.close();
  }
});

test("a draft red only on a fact the docs back: the fact shows in the copy, one yes confirms it, and the checks go green", async ({ page }) => {
  const gtm = await createGtm(await storeOf());
  try {
    // A fact only the docs back waits for a person; a draft that uses it arrives red.
    const f = await gtm.truth.addFact("strelva", "Owners act without an account", "DECISIONS.md#Owners take part without signing up");
    expect(f.status).toBe("unverified");
    await gtm.assets.save("strelva", "owners-note", { kind: "post", card: "home", title: "Owners note", body: `Your clients approve changes by email. {${f.id}}.` });
    await page.reload();
    await page.getByRole("button", { name: /^Owners note/ }).first().click();
    const copy = page.locator("aside[data-canvas-panel]");
    const checks = copy.getByRole("region", { name: "Checks" });
    await expect(checks.getByText("Facts confirmed")).toBeVisible({ timeout: 5000 });
    await expect(copy.getByRole("button", { name: /^(Yes, )?[Aa]pprove and open X$/ })).toBeDisabled();
    // The fact is right there: its words, the line that proves it, and the yes.
    const fact = checks.getByRole("group", { name: "Fact: Owners act without an account" });
    await expect(fact.getByText("Only your docs say it. Is it true?")).toBeVisible();
    await expect(fact.getByText(/DECISIONS\.md/)).toBeVisible();
    await fact.getByRole("button", { name: "It's true" }).click();
    // Confirmed in the file, and the draft is green without leaving the panel.
    await expect.poll(async () => (await gtm.truth.offer("strelva")).claims.find((c) => c.id === f.id)?.status, { timeout: 5000 }).toBe("verified");
    await expect(checks.getByText("Facts confirmed")).toBeHidden({ timeout: 5000 });
    await expect(copy.getByRole("button", { name: /^(Yes, )?[Aa]pprove and open X$/ })).toBeEnabled();
  } finally {
    await gtm.assets.remove("strelva", "owners-note").catch(() => undefined);
    await gtm.close();
  }
});
