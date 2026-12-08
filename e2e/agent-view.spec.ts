// The agent's visual surface (docs/explorations/visual-canvas.md, sections 3 and 4): the app tells the
// server what the person is looking at, an agent places three cards in that view clear of everything,
// they show up there on the person's screen, the agent can take a picture of the view, and the run's
// review sheet lists what it did.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { history } from "./history.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { sizeOf } from "../src/core/cards.ts";
import { rectOf, touches } from "../src/core/placement.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
let before = "";
// The undo history is in Postgres: put it back with the file, so the agent's kept run doesn't outlive this spec.
let kept: Awaited<ReturnType<typeof history.snapshot>> = [];
let gtm: Gtm;
type Tool = { handler: (a: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> };
let tools: Record<string, Tool>;
const call = async (name: string, args: Record<string, unknown>) => {
  const r = await (tools[name] as Tool).handler({ product: "strelva", agent: "Claude", ...args });
  if (r.isError) throw new Error(r.content[0]?.text);
  return JSON.parse(r.content[0]?.text ?? "null");
};

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  kept = await history.snapshot();
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
});
test.afterAll(async () => {
  writeFileSync(FILE, before);
  await history.restore(kept);
});

test("an agent places three cards inside the person's view, clear of everything, and the run's review lists them", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await expect(page.locator('[data-card="home"]')).toBeVisible();
  // The app tells the server where the person is looking, a moment after the board settles.
  await expect.poll(async () => (await gtm.views.latest("strelva"))?.viewport ?? null, { timeout: 10_000 }).not.toBeNull();
  const view = await call("get_view", {});
  expect(view).toMatchObject({ open: true, layout: "map" });
  expect(view.inView.length).toBeGreaterThan(0);
  const vp = view.viewport as { x: number; y: number; w: number; h: number };

  await call("begin_run", { prompt: "Lay out three hero angles" });
  const r = await call("place_cards", {
    why: "Three angles for the hero, where you're looking",
    cards: [
      { kind: "copy", frame: "x-post", draft: { body: "Your agent builds what each client needs. The owner says yes to the exact version." }, place: { view: true } },
      { kind: "fact", claim: "approval", place: { view: true } },
      { kind: "named", value: "promise", place: { view: true } },
    ],
  });
  expect(r.skipped).toEqual([]);
  expect(r.inView).toBe(true);
  expect(r.placed).toHaveLength(3);
  const board = await gtm.truth.architecture("strelva");
  for (const p of r.placed as { id: string; at: [number, number]; size: [number, number] }[]) {
    // Inside the person's view…
    expect(p.at[0]).toBeGreaterThanOrEqual(vp.x);
    expect(p.at[1]).toBeGreaterThanOrEqual(vp.y);
    expect(p.at[0] + p.size[0]).toBeLessThanOrEqual(vp.x + vp.w);
    expect(p.at[1] + p.size[1]).toBeLessThanOrEqual(vp.y + vp.h);
    // …clear of every other card, at its real size.
    const me = board.nodes.find((n) => n.id === p.id);
    expect(me && sizeOf(me)).toEqual(p.size);
    for (const n of board.nodes) if (n.id !== p.id) expect(touches({ at: p.at, size: p.size }, rectOf(n), 0), `${p.id} on ${n.id}`).toBe(false);
  }

  // They land on the person's screen, in view, without the view moving.
  const canvas = page.locator('[aria-label^="The board."]').first();
  const box = await canvas.boundingBox();
  for (const p of r.placed as { id: string }[]) {
    const card = page.locator(`[data-card="${p.id}"]`);
    await expect(card).toBeVisible();
    const b = await card.boundingBox();
    expect(b && box && b.x >= box.x - 1 && b.y >= box.y - 1 && b.x + b.width <= box.x + box.width + 1 && b.y + b.height <= box.y + box.height + 1).toBe(true);
  }

  // A picture of the person's view, taken by opening the app at it.
  const shot = await call("get_view", { picture: true });
  expect(shot.problem ?? null).toBeNull();
  expect(shot.picture).toMatch(/\.png$/);
  expect(existsSync(shot.picture)).toBe(true);
  // Taking it didn't post its own view over the person's, or tidy their board.
  expect((await gtm.views.latest("strelva"))?.viewport).toEqual(view.viewport);
  const after = await gtm.truth.architecture("strelva");
  for (const n of board.nodes) expect(after.nodes.find((x) => x.id === n.id)?.at).toEqual(n.at);

  // The run's review lists the three cards, the suggested copy in its frame, and Keep at the foot.
  await page.getByRole("tab", { name: /^Activity/ }).click();
  const run = page.getByRole("article", { name: "Run by Claude Code" }).first();
  await run.getByRole("button", { name: "Review" }).click();
  const sheet = page.getByRole("dialog", { name: "Review the run" });
  await expect(sheet).toBeVisible();
  const onBoard = sheet.getByRole("region", { name: "On the board" });
  await expect(onBoard).toContainText("Added");
  await expect(onBoard.getByRole("listitem")).toHaveCount(3);
  await expect(sheet.getByRole("region", { name: "Suggested copy" })).toContainText("The owner says yes to the exact version");
  await expect(sheet.getByRole("button", { name: "Keep the run" })).toBeVisible();
  await sheet.getByRole("button", { name: "Keep the run" }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(async () => (await gtm.truth.history("strelva"))[0]?.settled ?? false, { timeout: 10_000 }).toBe(true);
});
