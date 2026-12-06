// The board, end to end, against the Strelva fixture: what a person does on the canvas and what
// they see when the .tract file changes underneath them (as when Claude edits it over MCP).
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { cardNamed, FILE, fileHas, onStrelva } from "./helpers.ts";

onStrelva();

// Every write the page sends while a test runs.
const writes = (page: Page): string[] => {
  const list: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") list.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  return list;
};
const edit = (from: string, to: string) => writeFileSync(FILE, readFileSync(FILE, "utf8").replace(from, to));
const board = async (page: Page) => (await (await page.request.get("/api/products/strelva/workspace")).json()) as { architecture: { nodes: { id: string; label: string; at?: [number, number] }[]; edges: unknown[] } };
const setBoard = async (page: Page, architecture: unknown) => expect((await page.request.put("/api/products/strelva/architecture", { data: { architecture } })).ok()).toBe(true);

test("a card opens in the panel beside the board, and looking writes nothing", async ({ page }) => {
  const sent = writes(page);
  await cardNamed(page, "Agency owners").click();
  const panel = page.getByRole("dialog", { name: /Agency owners/ });
  const card = await page.locator("[data-card]", { has: cardNamed(page, "Agency owners") }).boundingBox();
  const box = await panel.boundingBox();
  expect(card && box && box.x >= card.x + card.width - 1).toBe(true);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  expect(sent).toEqual([]);
});

test("a change to the .tract file shows without a reload", async ({ page }) => {
  edit("label: Freelance developers", "label: Freelance developers who ship");
  await expect(cardNamed(page, "Freelance developers who ship")).toBeVisible({ timeout: 5000 });
});

test("what waits on you is one list, the product menu counts the same, and the checks pill counts checks", async ({ page }) => {
  const n = await page.getByRole("list", { name: /Waiting on you/ }).getByRole("listitem").count();
  expect(n).toBeGreaterThan(0);
  await page.getByRole("button", { name: /^Product: / }).click();
  await expect(page.getByRole("menuitem", { name: /^Strelva/ }).getByLabel(`${n} waiting on you`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /^Checks: (Checks pass|\d+ checks? (to look at|failing))$/ })).toBeVisible();
});

test("a press that ends off the canvas never drags a card later", async ({ page }) => {
  const sent = writes(page);
  const b = await cardNamed(page, "Coding agents").boundingBox();
  if (!b) throw new Error("No card");
  await page.mouse.move(b.x + 20, b.y + 10);
  await page.mouse.down();
  // The button comes up outside the window, where the page never hears it.
  await page.dispatchEvent("body", "pointercancel");
  await page.mouse.up();
  await page.mouse.move(b.x + 300, b.y + 200, { steps: 5 });
  await page.waitForTimeout(300);
  expect(sent.filter((s) => s.includes("/architecture"))).toEqual([]);
});

test("a broken .tract file says so, keeps the board, and recovers when fixed", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const before = readFileSync(FILE, "utf8");
  writeFileSync(FILE, `${before}\n  nodes: [this is: not: valid yaml\n`);
  await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 5000 });
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
  writeFileSync(FILE, before);
  await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 5000 });
  expect(errors).toEqual([]);
});

test("sixty cards stay quick to open and move between", async ({ page }) => {
  const { architecture } = await board(page);
  const extra = Array.from({ length: 60 }, (_, i) => ({ id: `bulk-${i}`, kind: "surface", label: `Bulk page ${i} with a longer name that wraps onto two lines`, status: "idea", surface: "owned", at: [1400 + (i % 6) * 300, Math.floor(i / 6) * 140] }));
  await setBoard(page, { ...architecture, nodes: [...architecture.nodes, ...extra] });
  await expect(page.locator("[data-card]")).toHaveCount(architecture.nodes.length + 60, { timeout: 5000 });
  const t0 = Date.now();
  await page.keyboard.press("Shift+1");
  await cardNamed(page, "Bulk page 59").click();
  await expect(page.getByRole("dialog", { name: /Bulk page 59/ })).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(1500);
});

test("an empty board offers one thing, draft it from the code, and says so once asked", async ({ page }) => {
  await setBoard(page, { nodes: [], edges: [] });
  const draft = page.getByRole("button", { name: "Draft from the code" });
  await expect(page.locator("[data-card]")).toHaveCount(0);
  await draft.click();
  // Running (Claude Code installed here) or open (waiting for an agent on tract mcp): either way it says so.
  const drafting = page.getByRole("status").filter({ hasText: /Claude (is reading your code|is starting to read your code|will draft your board)/ });
  await expect(drafting).toBeVisible({ timeout: 5000 });
  await page.reload();
  await expect(drafting).toBeVisible({ timeout: 5000 });
  await expect(draft).toHaveCount(0);
  for (const r of (await (await page.request.get("/api/products/strelva/workspace")).json()).requests as { id: number; status: string }[]) if (r.status === "open" || r.status === "running") await page.request.delete(`/api/requests/${r.id}`);
});

// Edits and Claude's changes never erase each other.

// Rename a card where it sits: double-click, type, Enter.
const rename = async (page: Page, from: string, to: string) => {
  await cardNamed(page, from).first().dblclick();
  await page.getByLabel("Card name").fill(to);
  await page.getByLabel("Card name").press("Enter");
};

test("undo takes back your edit and keeps Claude's change made after it", async ({ page }) => {
  await rename(page, "Agency owners", "Agency owners U1");
  await expect.poll(() => fileHas("label: Agency owners U1")).toBe(true);
  edit("label: Coding agents", "label: Coding agents by Claude");
  await expect(cardNamed(page, "Coding agents by Claude")).toBeVisible({ timeout: 5000 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => fileHas("label: Agency owners\n")).toBe(true);
  expect(fileHas("label: Coding agents by Claude")).toBe(true);
});

test("a save from a board that missed a change writes only its own edit", async ({ page }) => {
  const stale = (await board(page)).architecture;
  edit("label: Coding agents", "label: Coding agents by Claude");
  const mine = { ...stale, nodes: stale.nodes.map((n) => (n.label === "Freelance developers" ? { ...n, label: "Freelancers S1" } : n)) };
  expect((await page.request.put("/api/products/strelva/architecture", { data: { architecture: mine, base: stale } })).ok()).toBe(true);
  expect(fileHas("label: Freelancers S1") && fileHas("label: Coding agents by Claude")).toBe(true);
});

test("fast edits land in order: the last one wins", async ({ page }) => {
  for (let i = 1; i <= 6; i++) await rename(page, i === 1 ? "Agency owners" : `Agency owners R${i - 1}`, `Agency owners R${i}`);
  await expect.poll(() => fileHas("label: Agency owners R6"), { timeout: 5000 }).toBe(true);
  await page.waitForTimeout(1500);
  expect(fileHas("label: Agency owners R6")).toBe(true);
  await expect(cardNamed(page, "Agency owners R6")).toBeVisible();
});

test("fast arrow nudges all count, and undo takes the burst back in one go", async ({ page }) => {
  const xOf = async () => (await board(page)).architecture.nodes.find((n) => n.label === "Coding agents")?.at?.[0];
  const x0 = await xOf();
  if (x0 === undefined) throw new Error("No position");
  await cardNamed(page, "Coding agents").click();
  // The card stays selected with its panel open; the keys go to the board.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 15; i++) await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(xOf, { timeout: 5000 }).toBe(x0 + 150);
  await page.waitForTimeout(500);
  expect(await xOf()).toBe(x0 + 150);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(xOf, { timeout: 5000 }).toBe(x0);
});

test("a fact that lost its proof: ask Claude to fix it, or drop it", async ({ page }) => {
  const fact = /says: Works with Claude Code, Codex or Cursor/;
  edit("proof: DECISIONS.md#Claude Code, Codex, Cursor", "proof: DECISIONS.md#A phrase nothing has any more");
  // Below 1024px what waits on you is the same list, every row with its actions.
  await page.setViewportSize({ width: 800, height: 900 });
  const row = page.getByRole("listitem").filter({ hasText: "“Works with Claude Code, Codex or Cursor” has no proof" });
  await expect(row.getByRole("button", { name: "Ask Claude to fix it" })).toBeVisible({ timeout: 5000 });
  await row.getByRole("button", { name: "Drop it" }).click();
  // Dropped, never deleted: it leaves the facts and keeps its history under `dropped`.
  const live = () => readFileSync(FILE, "utf8").split(/^dropped:/m);
  await expect.poll(() => fact.test(live()[0] ?? ""), { timeout: 5000 }).toBe(false);
  expect(fact.test(live()[1] ?? "")).toBe(true);
  await expect(row).toHaveCount(0, { timeout: 5000 });
});

test("Edit in the panel edits a card where it sits; Enter saves it", async ({ page }) => {
  await cardNamed(page, "Guides").first().click();
  await page.getByRole("dialog", { name: /^Guides/ }).getByRole("button", { name: "Edit its name and line" }).click();
  await expect(page.getByLabel("Card name")).toBeFocused();
  await page.getByLabel("Card name").fill("Guides for agency owners");
  await page.getByLabel("Card name").press("Enter");
  await expect.poll(() => fileHas("label: Guides for agency owners"), { timeout: 5000 }).toBe(true);
});

test("Claude's unkept cards are faded with its cursor on them: Tab keeps them, or Keep on the line over the tools", async ({ page }) => {
  const unkept = readFileSync(FILE, "utf8").replace(/\n {4}settled: true/g, "");
  writeFileSync(FILE, unkept);
  const cursor = page.getByText("Claude · Tab to keep, U to undo");
  await expect(cursor).toBeVisible({ timeout: 5000 });
  await page.mouse.click(700, 120);
  await page.keyboard.press("Tab");
  await expect(cursor).toBeHidden({ timeout: 5000 });
  await expect.poll(() => fileHas("settled: true"), { timeout: 5000 }).toBe(true);
  writeFileSync(FILE, unkept);
  const line = page.getByRole("note").filter({ hasText: "Tab keeps them" });
  await line.getByRole("button", { name: "Keep" }).click();
  await expect.poll(() => fileHas("settled: true"), { timeout: 5000 }).toBe(true);
  await expect(line).toBeHidden();
});
