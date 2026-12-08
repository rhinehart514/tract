// Racing angles on one board: fork a copy card from its hover bar, see arms A and B side by side in
// a race frame, results come back by each arm's own ref, the frame says who leads, Keep B drops arm A,
// and Undo in the toast brings it back. Seeded the way a tool would, through the store the server uses.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { connectStore } from "../src/shared/storehost.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
const SHOTS = "docs/explorations/ux/shots";
let before = "";
let gtm: Gtm;

// A picture of the race with nothing selected, panned so its arms sit in view.
const shoot = async (page: Page, name: string) => {
  await page.keyboard.press("Escape");
  const box = await page.getByRole("group", { name: /^Race / }).boundingBox();
  if (box) {
    await page.mouse.move(560, 450);
    await page.mouse.wheel(box.x + box.width / 2 - 560, box.y + box.height / 2 - 450);
  }
  await page.mouse.move(5, 880);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  // The person's hero, drawn as a copy card in its homepage frame, in clear space right of the board.
  await gtm.assets.save("strelva", "race-hero", { kind: "hero", title: "Check any site", body: "See your site the way a buyer does, before they leave." });
  const base = await gtm.truth.architecture("strelva");
  const next = structuredClone(base);
  const right = Math.max(...base.nodes.map((n) => (n.at?.[0] ?? 0) + 300), ...(base.frames ?? []).map((f) => f.at[0] + f.size[0]));
  const top = Math.min(...base.nodes.map((n) => n.at?.[1] ?? 0));
  next.nodes.push({ id: "race-hero-card", kind: "copy", label: "", copy: "race-hero", frame: "hero-desktop", at: [right + 200, top + 120] });
  await gtm.truth.saveProduction("strelva", next, base);
});

test.afterAll(async () => {
  writeFileSync(FILE, before);
  await gtm.store.run("delete from signal_outcomes where product = ? and ref like ?", "strelva", "race-hero%");
  await gtm.close();
});

test("fork a copy card, race A against B by ref, keep B, and undo brings A back", async ({ page }) => {
  await page.goto("/#/p/strelva/b/race-hero-card");
  const hero = page.locator('[data-card="race-hero-card"]');
  await expect(hero).toBeVisible();
  // Not selected: the hover bar floats over a card the pointer is on.
  await page.keyboard.press("Escape");
  await page.mouse.move(5, 400);
  await hero.hover();
  await page.getByRole("toolbar", { name: /^Quick actions/ }).getByRole("button", { name: "Fork" }).click();
  await expect(page.getByText("Forked Check any site into B", { exact: true }).first()).toBeVisible();

  // Two arms side by side in one race frame, each with its own number, and too early to call.
  const race = page.getByRole("group", { name: /^Race Check any site/ });
  await expect(race).toBeVisible();
  await expect(page.getByRole("button", { name: /^Frame Check any site: A \/ B/ })).toBeVisible();
  await expect(race.locator('[data-arm="A"]')).toContainText("No visits yet");
  await expect(race.locator('[data-arm="B"]')).toContainText("No visits yet");
  await expect(race).toContainText("Too few visits to call: 0 of 100 visits");
  await expect(race.getByRole("button", { name: /^Keep one arm/ })).toBeVisible();
  const b = (await gtm.truth.architecture("strelva")).nodes.find((n) => n.race?.arm === "B" && n.kind === "copy");
  expect(b?.copy).toBe("race-hero-b");
  const ax = (await hero.boundingBox())?.x ?? 0;
  const bx = (await page.locator(`[data-card="${b?.id}"]`).boundingBox())?.x ?? 0;
  expect(bx).toBeGreaterThan(ax);

  // Results come back by each arm's own ref.
  const view = (await gtm.workspace("strelva")).races?.[0];
  const success = view?.success[0] ?? "signup";
  const rec = (ref: string, kind: string, value: number) => gtm.recordOutcome({ product: "strelva", ref, kind: kind as "visit", value, observedAt: "2026-12-06", source: "Vercel", sourceRef: `${ref}-${kind}`, createdBy: "claude" });
  await rec("race-hero", "visit", 40);
  await rec("race-hero-b", "visit", 60);
  await page.goto(`/#/p/strelva/b/${b?.id}`);
  await expect(race).toContainText("Too few visits to call: 40 of 100 visits");
  await shoot(page, "canvas-races-too-early");

  await gtm.recordOutcome({ product: "strelva", ref: "race-hero", kind: "visit", value: 360, observedAt: "2026-12-07", source: "Vercel", sourceRef: "race-hero-visit-more", createdBy: "claude" });
  await gtm.recordOutcome({ product: "strelva", ref: "race-hero-b", kind: "visit", value: 340, observedAt: "2026-12-07", source: "Vercel", sourceRef: "race-hero-b-visit-more", createdBy: "claude" });
  await rec("race-hero", success, 8);
  await rec("race-hero-b", success, 40);
  await page.reload();
  await expect(race).toContainText("B leads, 99%");
  await expect(race.locator('[data-arm="B"]')).toContainText("10%");
  await page.goto(`/#/p/strelva/b/${b?.id}`);
  await expect(race.locator('[data-arm="A"]')).toContainText("2.0%");
  const keep = race.getByRole("button", { name: "Keep B" });
  await expect(keep).toBeVisible();
  await shoot(page, "canvas-races-b-leads");

  // Keep B: arm A's card and copy go, and so does the race frame.
  await keep.click();
  await expect(page.getByText("Kept B in Check any site", { exact: true }).first()).toBeVisible();
  await expect(hero).toHaveCount(0);
  await expect(race).toHaveCount(0);
  await expect(page.locator(`[data-card="${b?.id}"]`)).toBeVisible();
  expect((await gtm.assets.list("strelva")).some((a) => a.id === "race-hero")).toBe(false);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/canvas-races-kept.png` });

  // Undo brings arm A, its copy and the race back.
  await page.getByRole("button", { name: "Undo" }).last().click();
  await expect(race).toContainText("B leads, 99%");
  await expect(race.locator('[data-arm="A"]')).toContainText("2.0%");
  await expect.poll(async () => (await gtm.truth.architecture("strelva")).nodes.find((n) => n.id === "race-hero-card")?.race?.arm).toBe("A");
  expect((await gtm.assets.list("strelva")).find((a) => a.id === "race-hero")?.title).toBe("Check any site");

  // ⌘Z takes a keep back the same way, copy included.
  await race.getByRole("button", { name: "Keep B" }).click();
  await expect(hero).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(race).toContainText("B leads, 99%");
  await expect.poll(async () => (await gtm.assets.list("strelva")).some((a) => a.id === "race-hero")).toBe(true);
});
