// First run is a first post (docs/explorations/go-wide.md, 1, 2 and 7), on a fresh product: its first open
// shows whether it can count and five drafts for X with their tagged links, not the bet form. One goes
// live, a read the way the schedule's agent records it lands within the first hour, "First visit from your
// X post, 12 minutes after it went out" shows, and then the bet opens pre-filled from it. Nothing is sent.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { tickOnce } from "../src/canvas/schedule.ts";
import { connectStore } from "../src/shared/storehost.ts";
import type { Discovered } from "../src/signal/connectors.ts";

const SHOTS = "docs/explorations/ux/shots";
const DIR = `${RUN_DIR}quill`;
const P = "quill";
const MIN = 60_000;
const VERCEL: Discovered = { name: "claude.ai Vercel", label: "Vercel", status: "connected", reads: ["mcp__claude_ai_Vercel__count_pageviews"], tools: 4, mailDraft: null };
let gtm: Gtm;

// A small product's site the way Strelva's was before its PR 680: a privacy filter that rebuilds every
// pageview without its query, and a waitlist that never says which link brought someone.
const FILES: Record<string, string> = {
  "README.md": "# Quill\n\nQuill turns your commits into a changelog developers actually read. Try it at https://quill.example.org\n",
  "src/lib/analytics-privacy.ts": 'import type { BeforeSendEvent } from "@vercel/analytics";\nexport const publicPageview = (event: BeforeSendEvent): BeforeSendEvent => {\n  const url = new URL(event.url);\n  return { type: "pageview", url: `${url.origin}${url.pathname}` };\n};\n',
  "src/app/api/waitlist/route.ts": "export async function POST(req: Request) {\n  const entry = await req.json();\n  return Response.json({ ok: true, lines: [`Email: ${entry.email}`] });\n}\n",
};

const shoot = async (page: Page, name: string) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test.beforeAll(async ({ request }) => {
  rmSync(DIR, { recursive: true, force: true });
  for (const [path, text] of Object.entries(FILES)) {
    mkdirSync(dirname(`${DIR}/${path}`), { recursive: true });
    writeFileSync(`${DIR}/${path}`, text);
  }
  execFileSync("git", ["init", "-q"], { cwd: DIR });
  execFileSync("git", ["add", "-A"], { cwd: DIR });
  execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "site", "--no-verify"], { cwd: DIR });
  // The app's own blank start: a .tract file from what the repo says, and the product registered.
  const r = await request.post("/api/start/blank", { data: { dir: DIR } });
  expect(r.ok()).toBe(true);
  expect((await r.json()).product).toBe(P);
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([VERCEL]));
});

test.afterAll(async ({ request }) => {
  await gtm.store.run("delete from signal_outcomes where product = ?", P);
  await gtm.store.run("delete from canvas_live where product = ?", P);
  await gtm.store.run("delete from connector_grants where product = ?", P);
  await gtm.store.run("delete from code_changes where product = ?", P);
  await gtm.store.run("delete from product_settings where product = ?", P);
  await gtm.close();
  await request.delete(`/api/products/${P}`);
  rmSync(DIR, { recursive: true, force: true });
});

test("a fresh product opens on five first posts, the first visit shows within the hour, then the bet from it", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/#/p/${P}`);

  // Five drafts for X, each with its tagged link and It's live; no bet form.
  const first = page.getByRole("region", { name: "First post" });
  await expect(first).toBeVisible();
  await expect(first.getByRole("heading", { name: "Post one of these: Posts on X" })).toBeVisible();
  await expect(first.locator("[data-live]")).toHaveCount(5);
  await expect(first.locator('[data-live="first-2"]').getByLabel("the link for a post on x", { exact: true })).toHaveText("https://quill.example.org/?ref=first-2");
  await expect(page.getByRole("region", { name: "Write the bet" })).toHaveCount(0);
  await expect(page.locator('[data-card="first-2-card"]')).toBeVisible();
  // Can it count? Not yet: said in one line, with the fix waiting as a pull request for the person to start.
  const count = first.getByRole("status", { name: "Can this product count" });
  await expect(count).toContainText("Can't count yet: the analytics drop ?ref= from pageviews, and sign-ups don't say which link brought them.", { timeout: 15_000 });
  const fix = (await gtm.changes.list(P))[0];
  expect(fix).toMatchObject({ status: "proposed", proposedBy: "Tract", title: "Keep the link's ref on pageviews and sign-ups" });
  await shoot(page, "first-post-drafts");

  // The person posts the second draft themselves, then says it's live.
  await first.locator('[data-live="first-2"]').getByRole("button", { name: "It's live" }).click();
  const ask = page.getByRole("dialog", { name: "Where do sign-ups and payments show up?" });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Done" }).click();
  await expect(first.locator('[data-live="first-2"]')).toContainText("Live since today");
  await expect(first).toContainText("Results are read every 5 minutes for the first hour");
  const since = (await gtm.live.since(P))["first-2"] ?? "";
  expect(since).toBeTruthy();

  // Five minutes later the schedule reads, the way its agent records: one visit, twelve minutes after it went out.
  await gtm.connectors.grant(P, DIR, VERCEL.name, true);
  const visitAt = new Date(Date.parse(since) + 12 * MIN).toISOString();
  const runner = {
    collect: async (prompt: string) => {
      expect(prompt).toContain('ref "first-2"');
      const r = await gtm.recordOutcome({ product: P, ref: "first-2", kind: "visit", value: 1, observedAt: visitAt, source: "Vercel", sourceRef: `Vercel:visit:first-2:${visitAt.slice(0, 10)}`, createdBy: "claude" });
      return { output: { recorded: r.duplicate ? 0 : 1, note: "1 visit.", missing: [] }, error: "", costUsd: 0.01, model: "haiku", calls: ["mcp__claude_ai_Vercel__count_pageviews"] };
    },
  } as unknown as AgentRunner;
  const tick = (await tickOnce(gtm, runner, Date.parse(since) + 5 * MIN)).find((t) => t.product === P);
  expect(tick).toMatchObject({ did: "pulled", result: { ok: true, recorded: 1 } });

  // The first visit, in one line, on the board.
  await expect(first.getByLabel("First visit")).toHaveText("First visit from your X post, 12 minutes after it went out.", { timeout: 15_000 });
  // The drafts step aside for what's live; the bet is next.
  await expect(first.locator("[data-live]")).toHaveCount(1);

  // Then the bet opens pre-filled from it.
  const write = page.getByRole("region", { name: "Write the bet" });
  await expect(write).toBeVisible();
  await expect(write).toContainText("From your first result");
  await expect(write).toContainText(/One of these posts brings 3 or more sign-ups by [A-Z][a-z]{2} \d+/);
  await shoot(page, "first-post-visit");
  await write.getByRole("button", { name: "Use this bet" }).click();
  await expect.poll(async () => (await gtm.truth.offer(P)).bet?.says ?? "").toMatch(/^One of these posts brings 3 or more sign-ups by /);
  expect((await gtm.truth.offer(P)).bet?.test?.pass).toBe("3 sign-ups");
  // With the bet written, the first run steps aside.
  await expect(first).toHaveCount(0);
});

test("on a phone, the first post comes before the bet too", async ({ page }) => {
  await gtm.store.run("delete from signal_outcomes where product = ?", P);
  // Back to before the bet: the bet the first test wrote comes off.
  const o = await gtm.truth.offer(P);
  await page.request.put(`/api/products/${P}/bet`, { data: { stage: "testing", says: "", test: null, primary: "", log: o.bet?.log ?? [] } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/#/p/${P}`);
  const first = page.getByRole("region", { name: "First post" });
  await expect(first).toBeVisible();
  await expect(first.locator("[data-live]")).toHaveCount(5);
  await shoot(page, "first-post-phone");
});
