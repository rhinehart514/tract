// Results come back on their own (docs/explorations/next-results-and-first-board.md, part 1), on Strelva:
// ship a new homepage promise from a forked frame, see where it goes and its tagged link, press It's live,
// answer "where do results show up?" once; race the headline against a B, put B live from its panel, feed
// hourly reads the way the schedule's agent would, see visits and sign-ups per version on the race, and get
// "Keep B?" on home, from where Keep B ends the race. Nothing is sent anywhere.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { tickOnce } from "../src/canvas/schedule.ts";
import { connectStore } from "../src/shared/storehost.ts";
import type { Discovered } from "../src/signal/connectors.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
const SHOTS = "docs/explorations/ux/shots";
const P = "strelva";
const HOUR = 3_600_000;
const VERCEL: Discovered = { name: "claude.ai Vercel", label: "Vercel", status: "connected", reads: ["mcp__claude_ai_Vercel__count_pageviews"], tools: 4, mailDraft: null };
let before = "";
let gtm: Gtm;

const shoot = async (page: Page, name: string) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  // The test's own handle on the store the server uses, with Vercel connected to Claude.
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([VERCEL]));
  // The homepage hero, approved, saying the promise with the site's link, in a Homepage frame right of the board.
  const a = await gtm.assets.save(P, "loop-hero", { kind: "hero", title: "Sell what your agent builds", body: "{promise} Start at https://strelva.com" });
  await gtm.assets.approve(P, a.id, a.hash);
  const base = await gtm.truth.architecture(P);
  const right = Math.max(...base.nodes.map((n) => (n.at?.[0] ?? 0) + 400), ...(base.frames ?? []).map((f) => f.at[0] + f.size[0])) + 200;
  const top = Math.min(...base.nodes.map((n) => n.at?.[1] ?? 0));
  const r = await gtm.truth.applyOps(P, {
    base: await gtm.truth.rev(P),
    by: "you",
    why: "",
    ops: [
      { op: "frame", frame: { id: "homepage", label: "Homepage", at: [right, top], size: [560, 460] } },
      { op: "add", card: { id: "loop-hero-card", kind: "copy", label: "", copy: "loop-hero", frame: "hero-desktop" }, place: { at: [right + 40, top + 30] } },
    ],
  });
  expect(r.ok).toBe(true);
});

test.afterAll(async () => {
  writeFileSync(FILE, before);
  await gtm.store.run("delete from signal_outcomes where product = ? and ref like ?", P, "loop-hero%");
  await gtm.store.run("delete from canvas_live where product = ?", P);
  await gtm.store.run("delete from product_settings where product = ? and (key like ? or key = ?)", P, "keep-later:%", "results:asked");
  await gtm.store.run("delete from connector_grants where product = ?", P);
  await gtm.store.run("delete from race_steps where product = ?", P);
  await gtm.close();
});

test("ship a new promise, put it live, race B against it, read hourly, and keep B from home", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/#/p/${P}/b/loop-hero-card`);
  await expect(page.locator('[data-card="loop-hero-card"]')).toBeVisible();
  await page.keyboard.press("Escape");

  // Fork the Homepage frame with a new promise, typed where it's focused, and ship it.
  await page.locator('[data-frame="homepage"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Fork with a different promise" }).click();
  const value = page.getByRole("textbox", { name: "This frame's promise" });
  await expect(value).toBeFocused();
  await value.fill("See your site the way a buyer does.");
  await value.press("Enter");
  await expect.poll(async () => (await gtm.truth.architecture(P)).frames?.find((f) => f.id === "homepage-fork")?.values?.promise).toBe("See your site the way a buyer does.");
  await page.getByRole("group", { name: "Frame Homepage (fork): fork or ship" }).getByRole("button", { name: "Ship" }).click();
  const drawer = page.getByRole("dialog", { name: "Ship “Homepage (fork)”" });
  await expect(drawer.getByRole("button", { name: "Save to the file" })).toBeEnabled();
  await drawer.getByRole("button", { name: "Save to the file" }).click();

  // The drawer turns into going live: where it goes, the link with its ref, and It's live.
  const out = page.getByRole("dialog", { name: "Put “Homepage (fork)” out" });
  await expect(out).toBeVisible();
  const row = out.locator('[data-live="loop-hero"]');
  await expect(row).toContainText("The homepage");
  await expect(row.getByLabel("the link for the homepage", { exact: true })).toHaveText("https://strelva.com/?ref=loop-hero");
  await shoot(page, "results-going-live");
  await row.getByRole("button", { name: "It's live" }).click();

  // Asked once, the first time anything goes live: where do sign-ups and payments show up? (No agent
  // runs here, so nothing is connected to Claude.)
  const ask = page.getByRole("dialog", { name: "Where do sign-ups and payments show up?" });
  await expect(ask).toBeVisible();
  await shoot(page, "results-where-from");
  await ask.getByRole("button", { name: "Done" }).click();
  await expect(ask).toBeHidden();
  expect(await gtm.live.asked(P)).toBe(true);
  await expect(row).toContainText("Live since today");
  expect((await gtm.live.since(P))["loop-hero"]).toBeTruthy();
  await out.getByRole("button", { name: "Back to the board" }).click();
  await expect(out).toBeHidden();

  // Race a new headline against it (the person's Fork on the card), and approve B's words.
  await gtm.races.fork(P, { what: { cards: ["loop-hero-card"] }, arms: 1, name: "Homepage hero", by: "you", why: "" });
  const board = await gtm.truth.architecture(P);
  const bCard = board.nodes.find((n) => n.race?.arm === "B" && n.copy);
  const race = board.nodes.find((n) => n.id === "loop-hero-card")?.race?.race ?? "";
  expect(bCard?.copy).toBe("loop-hero-b");
  const b = await gtm.assets.save(P, "loop-hero-b", { title: "Know what buyers see", body: "Strelva reads your site the way a buyer does. Start at https://strelva.com" });
  await gtm.assets.approve(P, b.id, b.hash);

  // B goes live from its own panel; A is live already.
  await page.goto(`/#/p/${P}/b/${bCard?.id}`);
  const panel = page.getByRole("region", { name: "Going live" });
  await expect(panel.locator('[data-live="loop-hero-b"]')).toContainText("The homepage");
  await expect(panel.getByLabel("the link for the homepage", { exact: true })).toHaveText("https://strelva.com/?ref=loop-hero-b");
  await panel.getByRole("button", { name: "It's live" }).click();
  await expect(panel).toContainText("Live since today");
  // No second ask: it was answered once.
  await expect(page.getByRole("dialog", { name: "Where do sign-ups and payments show up?" })).toBeHidden();

  // Hourly reads, the way the schedule's agent records them: each read sees the day's counts so far,
  // under the same source ids, and the bigger count wins.
  await gtm.connectors.grant(P, `${RUN_DIR}strelva`, VERCEL.name, true);
  const success = (await gtm.workspace(P)).races?.find((x) => x.race === race)?.success[0] ?? "signup";
  const day = new Date().toISOString().slice(0, 10);
  let hour = 0;
  const totals = { "loop-hero": [400, 12], "loop-hero-b": [400, 25] } as const;
  const runner = {
    collect: async (prompt: string) => {
      hour += 1;
      expect(prompt).toContain("today's so far included");
      let recorded = 0;
      for (const [ref, [visits, wins]] of Object.entries(totals)) {
        const share = Math.min(1, hour / 3);
        for (const [kind, value] of [["visit", Math.round(visits * share)], [success, Math.round(wins * share)]] as const) {
          if (!value) continue;
          const r = await gtm.recordOutcome({ product: P, ref, kind, value, observedAt: day, source: "Vercel", sourceRef: `Vercel:${kind}:${ref}:${day}`, createdBy: "claude" });
          if (!r.duplicate) recorded++;
        }
      }
      return { output: { recorded, note: `Read hour ${hour}.`, missing: [] }, error: "", costUsd: 0.02, model: "haiku", calls: ["mcp__claude_ai_Vercel__count_pageviews"] };
    },
  } as unknown as AgentRunner;
  const now = Date.now();
  const strelva = async (at: number) => (await tickOnce(gtm, runner, at)).find((t) => t.product === P);
  for (let h = 0; h < 3; h++) expect(await strelva(now + h * HOUR + 1000)).toMatchObject({ did: "pulled", result: { ok: true } });
  // Three minutes after the last read, the next isn't due yet (the first hour reads every five).
  expect(await strelva(Date.now() + 3 * 60_000)).toMatchObject({ did: "not_due" });

  // The race shows each version's visits and sign-ups by its own ref.
  await page.goto(`/#/p/${P}/b/${bCard?.id}`);
  const head = page.getByRole("group", { name: /^Race Homepage hero/ });
  await expect(head.locator('[data-arm="A"]')).toContainText("of 400 visits");
  await expect(head.locator('[data-arm="A"]')).toContainText("12 ");
  await expect(head.locator('[data-arm="B"]')).toContainText("25 ");
  await expect(head).toHaveAttribute("aria-label", /B leads, 9\d%/);
  await page.keyboard.press("Escape");
  await shoot(page, "results-race-per-version");

  // Home: progress on the bet, what came back this week, and the one decision.
  await page.goto("/#/");
  await expect(page.getByLabel("Progress on the bet")).toHaveText(/1 of \d+ products? (has|have) results tied to/);
  const call = page.locator("[data-decision]").filter({ hasText: "Keep B?" });
  await expect(call).toContainText(/B got 2\.1× the .+ per visit\. Keep B\?/);
  await expect(call.getByRole("button", { name: "Not yet" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Strelva/ })).toContainText("800 visits");
  await shoot(page, "results-home-keep-b");

  // At 390px, the same decision with both ways out.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(call.getByRole("button", { name: "Keep B", exact: true })).toBeVisible();
  await expect(call.getByRole("button", { name: "Not yet" })).toBeVisible();
  await shoot(page, "results-home-keep-b-phone");
  await page.setViewportSize({ width: 1440, height: 900 });

  // Keep B: held a moment with Undo, then the race ends with B kept.
  await call.getByRole("button", { name: "Keep B", exact: true }).click();
  await expect.poll(async () => (await gtm.truth.architecture(P)).nodes.some((n) => n.race?.race === race), { timeout: 15_000 }).toBe(false);
  expect((await gtm.assets.list(P)).some((a) => a.id === "loop-hero-b")).toBe(true);
});
