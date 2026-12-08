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
import { history } from "./history.ts";

const REPO = `${RUN_DIR}strelva`;
// The same store the server uses, reached through the host that owns it (one owner per folder).
const storeOf = () => connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` });
const FILE = `${REPO}/strelva.tract`;
// The bet is a widget on the board; its detail opens in the Claude tab.
const openBet = async (page: Page) => {
  await page.locator('[data-card="w:bet"]').click();
  return page.getByRole("region", { name: /^The bet/ });
};
// A person's comment (an old board's page or intent folds into one), by its words.
const comment = (page: Page, words: string) => page.getByRole("button", { name: new RegExp(`^Note: ${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first();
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
  const menu = page.getByRole("button", { name: /^GTM:/ });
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
let changes: Awaited<ReturnType<typeof history.snapshot>> = [];
test.beforeAll(async ({ request }) => {
  const r = await request.post("/api/register", { data: { dir: REPO } });
  expect(r.ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
  changes = await history.snapshot();
});
// Every journey starts from the same file, and the same changes of Claude's to keep or undo.
test.beforeEach(async ({ page }) => {
  // These journeys are on the Map, the board of strategy cards; a product opens on its real things.
  await page.addInitScript(() => localStorage.setItem("tract:view", "map"));
  writeFileSync(FILE, original);
  await history.restore(changes);
  await page.goto("/#/p/strelva");
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
});
test.afterAll(async () => {
  writeFileSync(FILE, original);
  await history.restore(changes);
});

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
  // (Its own save, a moment after the words: wait for it the same way.)
  await expect.poll(() => fileHas(/by: "?20(2[6-9]|3\d)-01-15/), { timeout: 8000 }).toBe(true);
  // A checkpoint on the way: fewer than 3 by Jan 5, stop early. The written bet shows as its card; open it to change it.
  await page.getByRole("region", { name: /^The bet/ }).getByRole("button", { name: /Stop if fewer than/ }).click();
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
  // Nothing counted yet: one plain way in, the count typed.
  await bet.getByRole("button", { name: "Set the count" }).click();
  await bet.getByLabel("The count today").fill("1");
  await bet.getByRole("button", { name: "Save" }).click();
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
  await cardNamed(page, "Agency owners").first().click();
  const panel = page.getByRole("dialog", { name: /Agency owners/ });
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
  const compare = page.getByRole("dialog", { name: /^Compare 2 GTMs/ });
  await expect(compare.getByRole("region")).toHaveCount(2);
  await compare.getByRole("region", { name: "Main" }).getByRole("button", { name: "Open" }).click();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();

  await gtms(page);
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
  // The layers float over the Map when you ask for them.
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await expect(page.getByRole("region", { name: "Layers" }).getByText("Buyers")).toBeVisible();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: /^Frame Buyers/ }).first().click();
  await page.keyboard.press("Backspace");
  await expect.poll(() => fileHas("label: Buyers"), { timeout: 5000 }).toBe(false);
});

test("⌘K finds a card and opens it", async ({ page }) => {
  await page.mouse.click(700, 120);
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Find anything" });
  await expect(palette).toBeVisible();
  await page.keyboard.type("freelance");
  await expect(palette.getByRole("option", { name: /Freelance developers/ }).first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  await expect(page.getByRole("dialog", { name: /^Freelance developers/ })).toBeVisible();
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

test("a bet nothing has counted can be counted as 0, then set to any number", async ({ page, request }) => {
  await request.put("/api/products/strelva/bet", { data: { stage: "testing", says: "Agencies pay", test: { by: "2027-06-01", pass: "10 agencies" }, primary: "Paying agencies", log: [] } });
  // Groups of alike decisions across products opened: strelva's own, wherever they sit.
  type D = { product: string; kind: string; group?: D[] };
  const decisions = async () => ((await (await request.get("/api/portfolio")).json()) as { decisions: D[] }).decisions.flatMap((d) => d.group ?? [d]).filter((d) => d.product === "strelva").map((d) => d.kind);
  expect(await decisions()).toContain("count");
  await page.reload();
  const bet = await openBet(page);
  await expect(bet.getByText("Nothing counted yet.")).toBeVisible();
  // Counting zero is a count: the decision goes, and the chance math has a start.
  await bet.getByRole("button", { name: "Set the count" }).click();
  await bet.getByLabel("The count today").fill("0");
  await bet.getByLabel("The count today").press("Enter");
  await expect.poll(() => fileHas(/count:\s*\n\s*n: 0/), { timeout: 5000 }).toBe(true);
  await expect(bet.getByText("Nothing counted yet.")).toBeHidden();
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
  // Or start from one of three values most GTMs begin with.
  await page.getByRole("button", { name: "Your promise" }).click();
  await expect(page.locator('[data-card]:not([data-card^="w:"])')).toHaveCount(1, { timeout: 5000 });
  await expect(page.locator("#card-promise")).toBeVisible();
  rmSync(dir, { recursive: true, force: true });
});

test("coming back after a while: the catch-up pass until you finish it, then the board", async ({ page, context }) => {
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
  // It walks what happened while you were away; what waits on you stays in Start here.
  await expect(pass.getByText("Waiting on you")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(pass).toBeHidden();
  // Finished, it marks the time: back within the hour goes straight to the board.
  await page.reload();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
  await expect(pass).toBeHidden();
});

test("the app opens on the portfolio home: one count, ranked decisions, rows that open products, Back comes home", async ({ page, request }) => {
  const state = (await (await request.get("/api/state")).json()) as { products: { id: string; waiting: number }[] };
  const total = state.products.reduce((n, p) => n + p.waiting, 0);
  await page.goto("/");
  await expect(page).toHaveURL(/#\/$/);
  // The heading counts the rows under it: a row that covers several products ("2 products: check facts on
  // every commit") is one decision. The product menu's numbers add up per product.
  const decisions = page.getByRole("list", { name: "Decisions, first things first" });
  await expect(decisions.locator("li[data-decision]").first()).toBeVisible();
  const rows = await decisions.locator("li[data-decision]").count();
  expect(rows).toBeLessThanOrEqual(total);
  if (rows < 5) await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${rows} things? to decide$`) })).toBeVisible();
  // A product's row opens its board; Back comes home.
  await page.getByRole("table").getByRole("button", { name: "Strelva" }).click();
  await expect(page).toHaveURL(/#\/p\/strelva$/);
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("list", { name: "Decisions, first things first" })).toBeVisible();
  // The product menu goes home too, with the same count.
  await page.goto("/#/p/strelva");
  await page.getByRole("button", { name: "Strelva" }).first().click();
  const home = page.getByRole("menuitem", { name: /Portfolio/ });
  await expect(home).toContainText(String(total));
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
  await expect(page.getByRole("dialog", { name: /Agency owners/ })).toBeVisible();
  await expect(page).toHaveURL(/#\/p\/strelva\/b\/agency-owners$/);
});

test("on a phone the home is the decisions as cards, then the products", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByText(/^\d+ to decide · \d+ products?$/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Decisions, first things first" }).getByRole("button").first()).toBeVisible();
  await page.getByRole("list", { name: "Products" }).getByRole("button", { name: /Strelva/ }).click();
  await expect(page).toHaveURL(/#\/p\/strelva$/);
  await expect(page.getByRole("button", { name: /^Portfolio/ })).toBeVisible();
});

test("on a phone: what waits on you is a deck, and See all shows the list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const deck = page.getByRole("region", { name: "Waiting on you" });
  await expect(deck.getByText(/^Needs you · \d+/)).toBeVisible();
  // The deck's count is the product tab's: one list, one number.
  const n = Number(/· (\d+)/.exec((await deck.getByText(/^Needs you/).textContent()) ?? "")?.[1] ?? -1);
  await expect(page.getByRole("navigation", { name: "Products" }).getByRole("button", { name: /^Strelva/ }).getByLabel(`${n} waiting on you`)).toBeVisible();
  await deck.getByRole("button", { name: "See all" }).click();
  await expect(deck.getByRole("list", { name: /Waiting on you/ })).toBeVisible();
});

test("the selection bar says what a selected card can do, and right-click says the rest", async ({ page }) => {
  await comment(page, "Vercel partner directory").click();
  const bar = page.getByRole("toolbar", { name: "Selection" });
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: /Ask Claude/ }).click();
  await expect(page.locator("#bar-ask")).toBeFocused();
  await comment(page, "Vercel partner directory").click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Vercel partner directory" });
  await expect(menu).toBeVisible();
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/ops"));
  await menu.getByRole("menuitem", { name: /^Delete/ }).click();
  await expect(menu).toBeHidden();
  await expect(comment(page, "Vercel partner directory")).toHaveCount(0);
  // Saved: gone after a reload too (the file keeps it only in history, for undo).
  await saved;
  await page.reload();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
  await expect(comment(page, "Vercel partner directory")).toHaveCount(0);
});

test("a card from Claude offers Keep and Undo over it, and the hint says the keys", async ({ page }) => {
  await history.unsettle();
  await expect(page.getByRole("note").filter({ hasText: "Tab keeps" })).toBeVisible({ timeout: 5000 });
  await page.getByRole("group", { name: /^Claude: Change receipt/ }).getByRole("button").first().click();
  const bar = page.getByRole("toolbar", { name: "Selection" });
  await expect(bar.getByText("From Claude")).toBeVisible();
  await bar.getByRole("button", { name: /^Keep/ }).click();
  await expect.poll(() => history.settled(), { timeout: 5000 }).toBeGreaterThan(0);
  await expect(page.getByRole("note").filter({ hasText: "Tab keeps" })).toBeHidden();
});

test("the board's own menu tidies it into frames, then shows each frame's totals", async ({ page, request }) => {
  const ws = (await (await request.get("/api/products/strelva/workspace")).json()) as { rev: string };
  const framed = await request.post("/api/products/strelva/ops", { data: { base: ws.rev, why: "", ops: [{ op: "frame", frame: { id: "market", label: "Market", at: [-400, -400], size: [5000, 4000] } }] } });
  expect(framed.ok()).toBe(true);
  await page.mouse.click(1000, 800, { button: "right" });
  const menu = page.getByRole("menu", { name: "The board" });
  await menu.getByRole("menuitem", { name: "Tidy into frames" }).click();
  await expect(page.getByText("Tidied the board")).toBeVisible();
  await page.mouse.click(1000, 800, { button: "right" });
  await page.getByRole("menuitem", { name: /Overview/ }).click();
  await expect(page.getByText(/^\d+ cards?$/).first()).toBeVisible({ timeout: 5000 });
});

test("what waits on you reads in a few words: one row a line in the Inbox, no second checklist", async ({ page }) => {
  await look(page);
  const inbox = page.getByRole("region", { name: "Inbox" });
  await expect(inbox).toBeVisible();
  // Start here owns the first steps: the look pill holds the Inbox and the checks, nothing else.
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
  const surface = (id: string, label: string, y: number): ArchNode => ({ id, kind: "note", label, on: "agency-owners", at: [700, y] });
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
    await page.getByRole("tab", { name: /Activity · 1/ }).click();
    const run = page.getByRole("article", { name: "Run by Codex" });
    await expect(run.getByText("“make agents the front door”")).toBeVisible();
    await expect(run.getByText("Added 2")).toBeVisible();
    await expect(page.getByRole("region", { name: "Every write" }).getByText(/added “Change receipt”/)).toBeVisible();
    // Checkpoints aren't in the default panel: ⌘K brings them in.
    await command(page, "Checkpoints");
    await expect(page.getByRole("region", { name: "Checkpoints" }).getByText("Before agents")).toBeVisible();
    // Kept as one: both changes in the run settle.
    await run.getByRole("button", { name: "Keep the run" }).click();
    await expect.poll(async () => (await gtm.truth.history("strelva")).filter((h) => h.run && h.settled).length, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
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
  await comment(page, "Guides").click();
  await page.keyboard.press("ArrowRight");
  // A nudge is the person's placement: its line in the layout block is pinned (`you`).
  await expect.poll(() => fileHas(/^ {2}guides: \[-?\d+, -?\d+, you\]$/m), { timeout: 5000 }).toBe(true);
  await page.getByRole("tab", { name: /^Activity/ }).click();
  await expect(page.getByRole("region", { name: "Every write" }).getByText(/moved “Guides/)).toBeVisible({ timeout: 5000 });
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
  // The missing bet is said once, as what waits on you, not again as a check.
  await expect(checks.getByRole("region", { name: "Inbox" }).getByText("Write the bet")).toBeVisible();
  await expect(checks.getByText("No bet written")).toBeHidden();
  await page.keyboard.press("Escape");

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
    await expect(pass.getByText(/2 payments \(\$98\) · 31 visits came back on strelva\.com/)).toBeVisible();
    await page.keyboard.press("Escape");

    // The copy's chip says it in one quiet line; the bet counts the payments.
    await expect(page.getByRole("button", { name: /^Agency kit/ }).first()).toContainText("31 visits · $98");
    const bet = await openBet(page);
    await expect(bet.getByText("From 2 payments that came back by ref")).toBeVisible();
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
    await look(page);
    const inbox = page.getByRole("region", { name: "Inbox" });
    await inbox.getByRole("button", { name: /^Carry \?ref= through signup/ }).click({ timeout: 8000 });
    const panel = page.getByRole("dialog", { name: "Waiting on you" });
    await expect(panel.getByText(/merging it is your yes/)).toBeVisible();
    // Without Claude Code it says so plainly, and nothing changes.
    await panel.getByRole("button", { name: "Prepare the PR" }).click();
    await expect(panel.getByRole("alert")).toHaveText("Changing the product needs Claude Code on this computer.");
    await panel.getByRole("button", { name: "Let it go" }).click();
    await expect(panel).toBeHidden({ timeout: 5000 });
    await look(page);
    await expect(inbox.getByRole("button", { name: /Change the product/ })).toBeHidden();
  } finally {
    await gtm.store.run("delete from code_changes where product = 'strelva'");
    for (const t of ["activity", "agent_runs", "runs"]) await gtm.store.run(`delete from ${t} where product = 'strelva'`);
    await gtm.close();
  }
});

test("the board reads at a glance: a card says what to do with it, and G keeps only what blocks the bet", async ({ page }) => {
  // Pointing at a card floats what it's for.
  await cardNamed(page, "Agency owners").first().hover();
  const quick = page.getByRole("toolbar", { name: "Quick actions: Agency owners" });
  await expect(quick).toBeVisible();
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
    const copy = page.locator('aside[role="dialog"]');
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
    await expect(copy.getByText(/^Sent/)).toBeVisible();
  } finally {
    await gtm.assets.remove("strelva", "launch-note").catch(() => undefined);
    await gtm.close();
  }
});
