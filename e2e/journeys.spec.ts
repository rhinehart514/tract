// Whole journeys a person takes, end to end against the Strelva fixture and the real server: the
// bet from blank to killed, copy from empty to published in the repo, GTMs, frames, ⌘K, a number
// that counts the bet, a file lost and brought back from git, starting with no agent, an agent's
// run landing live, and the checks and trust switch.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { openDb } from "../src/shared/db.ts";
import { createGtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import type { Architecture, ArchNode } from "../src/core/types.ts";
import { createReadings } from "../src/signal/readings.ts";
import { cardNamed, db, FILE, fileHas, onStrelva, original, REPO } from "./helpers.ts";

onStrelva();

test("the bet: written in place, counted by hand, tested longer, killed with a reason", async ({ page }) => {
  const blanks: [string, string][] = [
    ["Who will pay", "agency owners"],
    ["What they pay for", "$49/mo for owner approval"],
    ["Decision date", "Jan 15"],
    ["How many must pay", "10 agencies"],
  ];
  for (const [label, text] of blanks) {
    await page.getByLabel(label).click();
    await page.keyboard.type(text);
  }
  await page.keyboard.press("Tab");
  await expect.poll(() => fileHas("says: Agency owners pay $49/mo for owner approval"), { timeout: 8000 }).toBe(true);
  // A year-less date is the next one, never 2001.
  await expect.poll(() => fileHas(/by: "?20(2[6-9]|3\d)-01-15/), { timeout: 5000 }).toBe(true);
  // A checkpoint on the way: fewer than 3 by Jan 5, stop early. The written bet shows as its card; open it to change it.
  await page.getByRole("region", { name: /^The bet/ }).getByRole("button", { name: /Stop if fewer than/ }).click();
  await page.getByLabel("Checkpoint count").click();
  await page.keyboard.type("3");
  await page.getByLabel("Checkpoint date").click();
  await page.keyboard.type("Jan 5");
  await page.keyboard.press("Tab");
  await expect.poll(() => fileHas(/checkpoints:\n\s+- by: "?20\d\d-01-05"?\n\s+atLeast: 3/), { timeout: 8000 }).toBe(true);
  await page.reload();
  const bet = page.getByRole("region", { name: /^The bet/ });
  await expect(bet.getByText("Next check: at least 3 by Jan 5, or stop.")).toBeVisible();
  await bet.getByRole("button", { name: /^\+ 1/ }).click();
  await expect.poll(() => fileHas(/count:\n\s+n: 1/), { timeout: 5000 }).toBe(true);
  await expect(page.getByRole("region", { name: "GTMs" }).getByText(/^1 of 10/)).toBeVisible();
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
  rmSync(join(REPO, "content"), { recursive: true, force: true });
  await cardNamed(page, "Free website check").first().click();
  await page.getByRole("dialog", { name: /Free website check/ }).getByRole("button", { name: "Add copy" }).click();
  await page.getByRole("menuitem", { name: "Homepage hero" }).click();
  const copy = page.locator('aside[role="dialog"]');
  await expect(copy.getByRole("tab", { name: "Copy" })).toHaveAttribute("aria-selected", "true");
  await copy.getByLabel("Headline").fill("Know when a client site breaks");
  await copy.getByPlaceholder(/Write it here/).fill("Know the moment a client site breaks. One check, one link.");
  await expect.poll(() => fileHas("Know the moment a client site breaks."), { timeout: 5000 }).toBe(true);
  // Soft checks take a second click naming what you vouch for.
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
});

test("GTMs: a blank one named as it's made, opened, and removed", async ({ page }) => {
  await page.getByRole("button", { name: "New GTM" }).click();
  await page.getByRole("menuitem", { name: /Blank GTM/ }).click();
  const name = page.getByLabel("GTM name");
  await expect(name).toBeFocused();
  await name.fill("Pest pros, packs of 40");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: /^Pest pros, packs of 40, / })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Draft from the code" })).toBeVisible();
  await expect.poll(() => fileHas("name: Pest pros, packs of 40"), { timeout: 5000 }).toBe(true);
  await page.getByRole("button", { name: /^Main, / }).click();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
  await page.getByRole("button", { name: "More for Pest pros, packs of 40" }).click();
  await page.getByRole("menuitem", { name: /Delete GTM/ }).click();
  await expect.poll(() => fileHas("Pest pros, packs of 40"), { timeout: 5000 }).toBe(false);
});

test("frames: draw one around a selection, name it, remove it; ⌘K tidies the board into lanes", async ({ page }) => {
  await cardNamed(page, "Agency owners").first().click();
  await cardNamed(page, "Freelance developers").first().click({ modifiers: ["Shift"] });
  await page.keyboard.press("f");
  const name = page.getByLabel("Frame name");
  await expect(name).toBeFocused();
  await name.fill("Buyers");
  await name.press("Enter");
  await expect.poll(() => fileHas("label: Buyers"), { timeout: 5000 }).toBe(true);
  await page.getByRole("button", { name: /^Frame Buyers/ }).click();
  await page.keyboard.press("Backspace");
  await expect.poll(() => fileHas("label: Buyers"), { timeout: 5000 }).toBe(false);
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("Tidy");
  await page.keyboard.press("Enter");
  await expect.poll(() => fileHas("id: lane-0"), { timeout: 5000 }).toBe(true);
});

test("⌘K finds a card and opens it", async ({ page }) => {
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Find anything" });
  await page.keyboard.type("guides");
  await expect(palette.getByRole("option", { name: /Guides/ }).first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  await expect(page.getByRole("dialog", { name: /^Guides/ })).toBeVisible();
});

test("a number from a connected tool counts the bet by itself", async ({ page }) => {
  await page.request.put("/api/products/strelva/bet", { data: { stage: "testing", says: "Agencies sign up", test: { by: "2027-06-01", pass: "30 sign-ups" }, primary: "", log: [] } });
  const readings = createReadings(db());
  const count = (value: number) => readings.record({ product: "strelva", nodeId: "waitlist", label: "sign-ups", value, period: "this week", source: "Vercel" });
  count(22);
  await page.reload();
  const bet = page.getByRole("region", { name: /^The bet/ });
  await bet.getByRole("button", { name: "Count it from a tool" }).click();
  await bet.getByRole("button", { name: /^sign-ups · 22/ }).click();
  await expect(bet.getByText(/Counting sign-ups from Vercel, live/)).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("region", { name: "GTMs" }).getByText(/^22 of 30/)).toBeVisible();
  count(25);
  await page.reload();
  await expect(page.getByRole("region", { name: "GTMs" }).getByText(/^25 of 30/)).toBeVisible();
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
  } finally {
    if (!existsSync(FILE)) writeFileSync(FILE, original.text);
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
  // Or start from one of three cards most GTMs begin with; it opens named, and Enter keeps the name.
  await page.getByRole("button", { name: "Who you sell to" }).click();
  await expect(page.locator("[data-card]")).toHaveCount(1, { timeout: 5000 });
  await page.keyboard.press("Enter");
  await expect(cardNamed(page, "Who you sell to")).toBeVisible();
  rmSync(dir, { recursive: true, force: true });
});

test("an agent's run from any harness lands live in the feed, with its checkpoint, and is kept as one", async ({ page }) => {
  // Codex on tract mcp, in another process: the same database, the real tools.
  const gtm = createGtm(openDb(`${RUN_DIR}tract.db`));
  type Tool = { handler: (a: unknown) => Promise<unknown> };
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const call = async (name: string, args: Record<string, unknown>) => (tools[name] as Tool).handler({ product: "strelva", agent: "Codex", ...args });
  const plus = (id: string, label: string, y: number): Architecture => {
    const a = gtm.truth.architecture("strelva");
    const card: ArchNode = { id, kind: "surface", surface: "machine", label, status: "idea", at: [700, y] };
    return { ...a, nodes: [...a.nodes, card] };
  };
  gtm.observe("strelva", "you");
  await call("begin_run", { prompt: "make agents the front door" });
  await call("save_checkpoint", { name: "Before agents" });
  await call("propose_architecture", { description: "a", architecture: plus("mcp-tool", "Website check as an MCP tool", 900) });
  await call("propose_architecture", { description: "b", architecture: plus("receipt", "Change receipt", 1000) });
  // It shows without a reload: the line over the tools, and the run in the feed.
  await expect(page.getByRole("note").filter({ hasText: "Codex added 2 cards" })).toBeVisible({ timeout: 8000 });
  await page.getByRole("tab", { name: /Activity · 1/ }).click();
  const run = page.getByRole("article", { name: "Run by Codex" });
  await expect(run.getByText("“make agents the front door”")).toBeVisible();
  await expect(run.getByText("Added 2")).toBeVisible();
  await expect(page.getByRole("region", { name: "Every write" }).getByText(/added “Change receipt”/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Checkpoints" }).getByText("Before agents")).toBeVisible();
  await run.getByRole("button", { name: "Keep the run" }).click();
  await expect.poll(() => (readFileSync(FILE, "utf8").match(/settled: true/g) ?? []).length, { timeout: 5000 }).toBeGreaterThanOrEqual(2);
  await expect(run).toBeHidden();
});

test("checks list what to fix in the Activity tab; the trust switch in Settings is the person's", async ({ page }) => {
  await page.getByRole("button", { name: /^Checks:/ }).click();
  await expect(page.getByRole("region", { name: "Checks" }).getByText("No bet written")).toBeVisible();
  await page.goto("/#/p/strelva/s/settings");
  const trust = page.getByRole("switch", { name: "Keep agents' board changes as they land" });
  await expect(trust).not.toBeChecked();
  await trust.click();
  await expect(trust).toBeChecked();
  await trust.click();
  await expect(trust).not.toBeChecked();
});

test("results come back by ref: on the copy's chip, in the Activity tab, and a pull from the bet says what it needs", async ({ page }) => {
  // Copy on the strelva.com card went out; an agent with Stripe and Vercel recorded what came back.
  const gtm = createGtm(openDb(`${RUN_DIR}tract.db`));
  gtm.truth.setBet("strelva", { stage: "testing", says: "Agencies buy the kit", test: { by: "2027-01-15", pass: "10 kits" }, primary: "Kits sold", log: [{ on: "2026-12-01", stage: "testing", why: "Started" }] });
  gtm.assets.save("strelva", "kit-post", { kind: "post", card: "home", title: "Agency kit", body: "The agency kit: https://buy.stripe.com/test_kit" });
  gtm.assets.approve("strelva", "kit-post", gtm.assets.list("strelva").find((a) => a.id === "kit-post")?.hash ?? "", "Testing results");
  gtm.assets.deliver("strelva", "kit-post", "copied");
  const rec = (kind: "visit" | "payment", value: number, currency: string | null, sourceRef: string) => gtm.recordOutcome({ product: "strelva", ref: "kit-post", kind, value, currency, observedAt: "2026-12-05", source: currency ? "Stripe" : "Vercel", sourceRef, createdBy: "claude" });
  rec("visit", 31, null, "e2e-v1");
  rec("payment", 49, "USD", "e2e-cs1");
  rec("payment", 49, "USD", "e2e-cs2");
  await page.reload();
  // The copy's chip says it in one quiet line; the bet counts the payments.
  await expect(page.getByRole("button", { name: /^Agency kit/ }).first()).toContainText("31 visits · $98");
  const bet = page.getByRole("region", { name: /^The bet/ });
  await expect(bet.getByText("From 2 payments that came back by ref")).toBeVisible();
  await expect(bet.getByText("Not pulled yet")).toBeVisible();
  // No agent on this server: pulling says so instead of pretending.
  await bet.getByRole("button", { name: "Pull results now" }).click();
  await expect(bet.getByText(/Pulling results needs Claude Code/)).toBeVisible();
  await page.getByRole("tab", { name: /^Activity/ }).click();
  await expect(page.getByRole("region", { name: "Results came back" }).getByText(/2 payments \(\$98\) · 31 visits came back on strelva\.com/)).toBeVisible();
});
