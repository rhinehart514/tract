// Writes as ops against a revision (docs/explorations/visual-canvas.md, section 1): an agent places cards
// over MCP from a board it read before the person moved anything, while the person drags. The drags
// stay where the person dropped them, pinned in the file's layout block, and nothing the agent placed
// lands on them.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import type { ArchNode } from "../src/core/types.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { history } from "./history.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
const SHOTS = new URL("../docs/explorations/ux/shots/", import.meta.url).pathname;
let original = "";
let changes: Awaited<ReturnType<typeof history.snapshot>> = [];

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
  changes = await history.snapshot();
});
test.afterAll(async () => {
  writeFileSync(FILE, original);
  await history.restore(changes);
});

// Where the file's layout block has a card: [x, y] and whether a person pinned it.
const placeOf = (id: string): { at: [number, number]; pinned: boolean } | null => {
  const m = new RegExp(`^ {2}${id}: \\[(-?\\d+), (-?\\d+)(, you)?\\]$`, "m").exec(readFileSync(FILE, "utf8"));
  return m ? { at: [Number(m[1]), Number(m[2])], pinned: Boolean(m[3]) } : null;
};

// A drag on the canvas, sent on drop as one move op.
const drag = async (page: Page, id: string, dx: number, dy: number) => {
  // A card still gliding to where the file says (a change that just landed) isn't where it's drawn yet.
  const card = page.locator(`#card-${id}`);
  let last = "";
  await expect
    .poll(async () => {
      const b = JSON.stringify(await card.boundingBox());
      const still = b === last;
      last = b;
      return still;
    }, { intervals: [250] })
    .toBe(true);
  const box = await card.boundingBox();
  if (!box) throw new Error(`no card ${id}`);
  const sent = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/ops"));
  await page.mouse.move(box.x + 30, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 30 + dx / 2, box.y + 12 + dy / 2, { steps: 6 });
  await page.mouse.move(box.x + 30 + dx, box.y + 12 + dy, { steps: 6 });
  await page.mouse.up();
  expect((await sent).ok()).toBe(true);
};

test("an agent places ten cards over MCP while the person drags: the drags stay, pinned, and nothing lands on them", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("tract:view", "map"));
  await page.goto("/#/p/strelva");
  await expect(page.locator("#card-guides")).toBeVisible();

  // The agent reads the board, then thinks for a while.
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  type Tool = { handler: (a: unknown) => Promise<{ content: { text: string }[] }> };
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const read = await gtm.truth.architecture("strelva");
  try {
    // The person drags a card into open space.
    await drag(page, "guides", 260, 220);
    const dropped = placeOf("guides");
    expect(dropped?.pinned).toBe(true);
    const at = dropped?.at ?? [0, 0];

    // The agent writes the board it read (where "guides" was somewhere else) plus ten new cards, five
    // of them right where the person just dropped "guides"; the person drags a second card meanwhile.
    const ideas: ArchNode[] = Array.from({ length: 10 }, (_, i) => ({ id: `angle-${i}`, kind: "note", label: `Angle ${i + 1}`, on: "agency-owners", at: i < 5 ? at : [at[0] + 900, at[1] + i * 150] }));
    const agent = tools.propose_architecture?.handler({ product: "strelva", agent: "Codex", description: "Ten angles for the hero", architecture: { ...read, nodes: [...read.nodes, ...ideas] } });
    await drag(page, "llms-txt", -200, 180);
    const out = JSON.parse((await agent)?.content[0]?.text ?? "{}") as { added: string[] };
    expect(out.added).toHaveLength(10);

    // Both drags held: each where the person dropped it, pinned.
    await expect.poll(() => placeOf("guides")).toEqual({ at, pinned: true });
    await expect.poll(() => placeOf("llms-txt")?.pinned).toBe(true);
    const second = placeOf("llms-txt")?.at ?? [0, 0];
    const board = await gtm.truth.architecture("strelva");
    expect(board.nodes.find((n) => n.id === "guides")?.at).toEqual(at);
    expect(board.nodes.find((n) => n.id === "llms-txt")?.at).toEqual(second);
    // No angle sits on a card the person placed, or on another angle.
    const angles = board.nodes.filter((x) => x.id.startsWith("angle-"));
    for (const n of angles) {
      const [x, y] = n.at ?? [0, 0];
      const others: [number, number][] = [at, second, ...angles.filter((m) => m !== n).map((m) => m.at ?? ([0, 0] as [number, number]))];
      for (const [px, py] of others) expect(Math.abs(x - px) < 260 && Math.abs(y - py) < 120).toBe(false);
    }

    // The app shows the agent's cards live, waiting for the person's keep, with the drags where they were left.
    await expect(page.locator("#card-angle-0")).toBeVisible({ timeout: 8000 });
    await expect(page.locator("#card-angle-9")).toBeAttached();
    // The whole board in view (Shift+1), for the picture.
    await page.keyboard.press("Escape");
    await page.mouse.click(1000, 160);
    await page.keyboard.press("Shift+Digit1");
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}canvas-sync-drags.png` });

    // Undoing the agent's change takes its cards away and leaves the drags.
    const [change] = await gtm.truth.history("strelva");
    expect(change).toMatchObject({ by: "Codex", added: ideas.map((n) => n.id) });
    await gtm.truth.undo("strelva", change?.at ?? "");
    await expect(page.locator("#card-angle-0")).toHaveCount(0, { timeout: 8000 });
    expect(placeOf("guides")).toEqual({ at, pinned: true });
  } finally {
    await gtm.close();
  }
});

test("Tidy leaves a card the person placed by hand where they put it", async ({ page }) => {
  writeFileSync(FILE, original);
  await history.restore(changes);
  await page.addInitScript(() => localStorage.setItem("tract:view", "map"));
  await page.goto("/#/p/strelva");
  await expect(page.locator("#card-guides")).toBeVisible();
  await drag(page, "guides", 300, 300);
  await expect.poll(() => placeOf("guides")?.pinned).toBe(true);
  const pinned = placeOf("guides");
  const free = placeOf("home");
  // Tidy, from ⌘K.
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByRole("combobox").fill("Tidy into frames");
  await page.getByRole("option", { name: /^Tidy into frames/ }).first().click();
  await expect.poll(() => placeOf("home")?.at).not.toEqual(free?.at);
  expect(placeOf("guides")).toEqual(pinned);
  await page.screenshot({ path: `${SHOTS}canvas-sync-tidy.png` });
});
