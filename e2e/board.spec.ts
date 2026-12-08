// The board, end to end, against the Strelva fixture: what a person does on the canvas and what
// they see when the .tract file changes underneath them (as when Claude edits it over MCP).
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { history } from "./history.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
// A card's face, by its name (its sentence follows in the same button).
const cardNamed = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`) });

// Writes through the ops API, the way the app sends them (core/boardops.ts), against the file's revision.
type Op = Record<string, unknown>;
const ops = async (request: APIRequestContext, list: Op[]) => {
  const ws = (await (await request.get("/api/products/strelva/workspace")).json()) as { rev: string };
  const r = await request.post("/api/products/strelva/ops", { data: { base: ws.rev, ops: list, why: "" } });
  expect(r.ok(), await r.text()).toBe(true);
};
const emptyBoard = async (request: APIRequestContext) => {
  const ws = (await (await request.get("/api/products/strelva/workspace")).json()) as { architecture: { nodes: { id: string }[] } };
  await ops(request, ws.architecture.nodes.map((n) => ({ op: "remove", card: n.id })));
};
// A person's comment on the board (an old board's page or intent folds into one), by its words.
const comment = (page: Page, words: string) => page.getByRole("button", { name: new RegExp(`^Note: ${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first();

let original = "";
let kept: Awaited<ReturnType<typeof history.snapshot>> = [];
test.beforeAll(async ({ request }) => {
  const r = await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } });
  expect(r.ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
  kept = await history.snapshot();
});
// Leave the file (and Claude's changes to undo) as they were found, for the specs that run after this one.
test.afterAll(async () => {
  writeFileSync(FILE, original);
  await history.restore(kept);
});

// Every write the page sends while a test runs.
const writes = (page: Page): string[] => {
  const list: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") list.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  return list;
};

test.beforeEach(async ({ page }) => {
  // These journeys are on the Map, the board of strategy cards; a product opens on its real things.
  await page.addInitScript(() => localStorage.setItem("tract:view", "map"));
  await page.goto("/#/p/strelva");
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
});

test("a card opens its editor beside it, and looking writes nothing", async ({ page }) => {
  const sent = writes(page);
  await cardNamed(page, "Agency owners").click();
  const editor = page.getByRole("dialog", { name: /Agency owners/ });
  await expect(editor).toBeVisible();
  const card = await page.locator("[data-card]", { has: cardNamed(page, "Agency owners") }).boundingBox();
  const box = await editor.boundingBox();
  expect(card && box && (box.x >= card.x + card.width - 1 || box.x + box.width <= card.x + 1)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  expect(sent).toEqual([]);
});

test("a change to the .tract file shows without a reload", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    // Older files hold the words on the card; once Tract writes the file they're its subject's name.
    writeFileSync(FILE, before.replace(/(label|name): Freelance developers\n/, "$1: Freelance developers who ship\n"));
    await expect(cardNamed(page, "Freelance developers who ship")).toBeVisible({ timeout: 5000 });
  } finally {
    writeFileSync(FILE, before);
  }
  await expect(cardNamed(page, "Freelance developers")).toBeVisible({ timeout: 5000 });
});

test("/ runs a command: the facts lens lists the facts", async ({ page }) => {
  await page.keyboard.press("/");
  await page.keyboard.type("facts");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /^Facts · \d+/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: /^Facts · \d+/ })).toBeHidden();
});

test("what waits on you is in the inbox, and opens in the right panel", async ({ page }) => {
  // The Inbox opens from the one pill in the top bar.
  await page.getByRole("button", { name: /^To look at:/ }).click();
  const inbox = page.getByRole("region", { name: "Inbox" });
  const first = inbox.getByRole("button").first();
  await expect(first).toBeVisible();
  // The row is a few words; the panel has the full wording and the actions.
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  const panel = page.getByRole("dialog", { name: "Waiting on you" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button").first()).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
});

test("the product menu, the Inbox and the checks pill count one thing each, and the first two agree", async ({ page }) => {
  // The pill counts what waits and the checks, and says both to a screen reader.
  await expect(page.getByRole("button", { name: /^To look at: \d+ things? waiting, (Checks pass|\d+ checks? (to look at|failing))$/ })).toBeVisible();
  await page.getByRole("button", { name: /^To look at:/ }).click();
  const heading = await page.getByRole("region", { name: "Inbox" }).getByRole("heading").textContent();
  const inbox = Number(/· (\d+)/.exec(heading ?? "")?.[1] ?? 0);
  expect(inbox).toBeGreaterThan(0);
  await expect(page.getByRole("region", { name: "Inbox" }).getByRole("listitem")).toHaveCount(inbox);
  await page.keyboard.press("Escape");
  // The pill's own number is the Inbox's: the checks are counted beside it, never added in.
  await expect(page.getByRole("button", { name: /^To look at:/ })).toHaveText(new RegExp(`^${inbox} waiting`));
  await page.getByRole("button", { name: /^Strelva/ }).first().click();
  await expect(page.getByRole("menuitem", { name: /Strelva/ }).getByLabel(`${inbox} waiting on you`)).toBeVisible();
  await page.keyboard.press("Escape");
});

test("a press that ends off the canvas never drags a card later", async ({ page }) => {
  const sent = writes(page);
  const card = cardNamed(page, "Coding agents");
  const b = await card.boundingBox();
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

// Messy data: what a person sees when the file breaks, when there's nothing, and when there's a lot.

test("a broken .tract file says so, keeps the board, and recovers when fixed", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    writeFileSync(FILE, `${before}\n  nodes: [this is: not: valid yaml\n`);
    await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 5000 });
    await expect(cardNamed(page, "Agency owners")).toBeVisible();
  } finally {
    writeFileSync(FILE, before);
  }
  await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 5000 });
  expect(errors).toEqual([]);
});

test("sixty cards stay quick to open and move between", async ({ page, request }) => {
  const before = readFileSync(FILE, "utf8");
  const ws = await (await request.get("/api/products/strelva/workspace")).json();
  const extra = Array.from({ length: 60 }, (_, i) => ({ op: "add", card: { id: `bulk-${i}`, kind: "note", label: `Bulk page ${i} with a longer name that wraps onto two lines`, on: "agency-owners" }, place: { at: [1400 + (i % 6) * 300, Math.floor(i / 6) * 140] } }));
  try {
    await ops(request, extra);
    // The board's own widgets (the bet) aren't cards.
    await expect(page.locator('[data-card]:not([data-card^="w:"])')).toHaveCount(ws.architecture.nodes.length + 60, { timeout: 5000 });
    const t0 = Date.now();
    await page.keyboard.press("Shift+1");
    await comment(page, "Bulk page 59").click();
    await expect(page.getByRole("dialog", { name: "Comment" })).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(1500);
    await page.keyboard.press("Escape");
  } finally {
    writeFileSync(FILE, before);
  }
});

test("an empty board offers one thing: draft it from the code", async ({ page, request }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    await emptyBoard(request);
    await expect(page.getByRole("button", { name: "Draft from the code" })).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-card]:not([data-card^="w:"])')).toHaveCount(0);
  } finally {
    writeFileSync(FILE, before);
  }
  await expect(cardNamed(page, "Agency owners")).toBeVisible({ timeout: 5000 });
});

// Edits and Claude's changes never erase each other.

const fileHas = (text: string) => readFileSync(FILE, "utf8").includes(text);

test("undo takes back your edit and keeps Claude's change made after it", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    await comment(page, "Guides").dblclick();
    const note = page.getByLabel("The note");
    await note.fill("Guides U1");
    await note.press("Escape");
    await expect.poll(() => fileHas("label: Guides U1")).toBe(true);
    writeFileSync(FILE, readFileSync(FILE, "utf8").replace("name: Coding agents\n", "name: Coding agents by Claude\n"));
    await expect(cardNamed(page, "Coding agents by Claude")).toBeVisible({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => fileHas("label: Guides. These people know client work.")).toBe(true);
    expect(fileHas("name: Coding agents by Claude")).toBe(true);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("a batch made on an older file writes only its own edit", async ({ request }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    const stale = ((await (await request.get("/api/products/strelva/workspace")).json()) as { rev: string }).rev;
    writeFileSync(FILE, before.replace(/(label|name): Coding agents\n/, "$1: Coding agents by Claude\n"));
    const r = await request.post("/api/products/strelva/ops", { data: { base: stale, ops: [{ op: "words", card: "guides", label: "Guides S1" }], why: "" } });
    expect(r.ok()).toBe(true);
    expect(fileHas("label: Guides S1")).toBe(true);
    expect(fileHas("name: Coding agents by Claude")).toBe(true);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("fast edits land in order: the last one wins", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    await comment(page, "Guides").dblclick();
    const note = page.getByLabel("The note");
    for (let i = 1; i <= 6; i++) {
      await note.fill(`Guides R${i}`);
      await page.waitForTimeout(i % 2 ? 700 : 50);
    }
    await note.press("Escape");
    await expect.poll(() => fileHas("label: Guides R6"), { timeout: 5000 }).toBe(true);
    await page.waitForTimeout(1500);
    expect(fileHas("label: Guides R6")).toBe(true);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("fast arrow nudges all count, and undo takes the burst back in one go", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  const xOf = async () => {
    const w = await (await page.request.get("/api/products/strelva/workspace")).json();
    return (w.architecture.nodes as { id: string; at?: [number, number] }[]).find((n) => n.id === "agents")?.at?.[0];
  };
  try {
    const x0 = await xOf();
    if (x0 === undefined) throw new Error("No position");
    await cardNamed(page, "Coding agents").click();
    // The card stays selected with its editor open; the keys go to the board.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    for (let i = 0; i < 15; i++) await page.keyboard.press("Shift+ArrowRight");
    // Nudges made while a save is in flight go out together as the next save, so the burst lands in
    // a write or two, not fifteen.
    await expect.poll(xOf, { timeout: 5000 }).toBe(x0 + 150);
    await page.waitForTimeout(500);
    expect(await xOf()).toBe(x0 + 150);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(xOf, { timeout: 5000 }).toBe(x0);
  } finally {
    writeFileSync(FILE, before);
  }
});

// First run: an empty board while Claude drafts it, and a fact whose proof left the code.

test("while Claude drafts an empty board, it says so, offers no second draft, keeps the board yours, and Cancel takes it back", async ({ page, request }) => {
  const before = readFileSync(FILE, "utf8");
  const draft = page.getByRole("button", { name: "Draft from the code" });
  try {
    await emptyBoard(request);
    await draft.click();
    // Running (Claude Code installed here) or open (waiting for an agent on tract mcp): either way it says so.
    const drafting = page.getByRole("status").filter({ hasText: /Claude (is reading your code|is starting to read your code|will draft your board)/ });
    await expect(drafting).toBeVisible({ timeout: 5000 });
    await expect(draft).toHaveCount(0);
    await page.reload();
    await expect(drafting).toBeVisible({ timeout: 5000 });
    await expect(draft).toHaveCount(0);
    // No agent here: the starters stay, the one thing to type is there to copy, and Cancel withdraws the ask.
    const waiting = page.getByRole("region", { name: "Waiting for an agent" });
    await expect(waiting.getByText("/mcp__tract__start")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add the first card" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Your promise" })).toBeVisible();
    await waiting.getByRole("button", { name: "Cancel" }).click();
    await expect(draft).toBeVisible({ timeout: 5000 });
    await page.reload();
    await expect(draft).toBeVisible({ timeout: 5000 });
  } finally {
    const now = await (await request.get("/api/products/strelva/workspace")).json();
    for (const r of now.requests as { id: number; asked: string; status: string }[]) if (r.asked === "Draft from the code" && (r.status === "open" || r.status === "running")) await request.delete(`/api/requests/${r.id}`);
    writeFileSync(FILE, before);
  }
  await expect(cardNamed(page, "Agency owners")).toBeVisible({ timeout: 5000 });
});

test("a fact that lost its proof: ask Claude to fix it, or drop it", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  const fact = /says: Works with Claude Code, Codex or Cursor/;
  expect(before).toMatch(fact);
  try {
    writeFileSync(FILE, before.replace("proof: DECISIONS.md#Claude Code, Codex, Cursor", "proof: DECISIONS.md#A phrase nothing has any more"));
    // Below 1024px what waits on you is the one list, narrow: opening a row puts it first with every answer.
    await page.setViewportSize({ width: 800, height: 900 });
    const list = page.getByRole("region", { name: "Waiting on you" });
    const words = list.getByRole("button", { name: /“Works with Claude Code, Codex or Cursor” has no proof/ });
    await words.click({ timeout: 5000 });
    const row = list;
    await expect(row.getByRole("button", { name: "Ask Claude to fix it" })).toBeVisible();
    await row.getByRole("button", { name: "Drop it" }).click();
    // Dropped, never deleted: it leaves the facts and keeps its history under `dropped`.
    const live = () => readFileSync(FILE, "utf8").split(/^dropped:/m);
    // Held a few seconds with Undo in the toast before it's sent.
    await expect(page.getByText("Dropped", { exact: true })).toBeVisible();
    await expect.poll(() => fact.test(live()[0] ?? ""), { timeout: 12000 }).toBe(false);
    expect(fact.test(live()[1] ?? "")).toBe(true);
    await expect(words).toHaveCount(0, { timeout: 5000 });
  } finally {
    writeFileSync(FILE, before);
  }
});

// The interaction layer: keys, in-place edits, Claude's ghosts, and the board zoomed out.

test("double-click edits a comment where it sits", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    await comment(page, "Guides").dblclick();
    const note = page.getByLabel("The note");
    await expect(note).toBeFocused();
    await note.fill("Guides for agency owners");
    await note.press("ControlOrMeta+Enter");
    await expect.poll(() => readFileSync(FILE, "utf8").includes("label: Guides for agency owners"), { timeout: 5000 }).toBe(true);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("Tab keeps Claude's change: its ghost cards go solid", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    // Mark Claude's last change as not kept yet, the way it lands.
    await history.unsettle();
    await expect(page.getByRole("note").filter({ hasText: "Tab keeps" })).toBeVisible({ timeout: 5000 });
    await page.mouse.click(700, 120);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("note").filter({ hasText: "Tab keeps" })).toBeHidden({ timeout: 5000 });
    await expect.poll(() => history.settled(), { timeout: 5000 }).toBeGreaterThan(0);
  } finally {
    writeFileSync(FILE, before);
    await history.restore(kept);
  }
});

test("zoomed out, frames read as their totals; ? lists the keys", async ({ page, request }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    await ops(request, [{ op: "frame", frame: { id: "market", label: "Market", at: [-400, -400], size: [5000, 4000] } }]);
    await page.keyboard.press("/");
    await page.keyboard.type("Tidy");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Find anything" })).toBeHidden();
    // Tidy fits the new layout in view, easing; let it land before zooming.
    await page.waitForTimeout(800);
    const board = page.getByLabel(/^The board\./);
    await board.focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press("ControlOrMeta+Minus");
    await expect(page.getByText(/^\d+ cards?$/).first()).toBeVisible({ timeout: 5000 });
    await page.keyboard.press("Shift+Digit1");
    await board.focus();
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Keys" })).toBeVisible();
  } finally {
    writeFileSync(FILE, before);
  }
});

test("⌘K finds a card by what it is, not only its name: reading finds the numbers", async ({ page }) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill("reading");
  await expect(page.getByRole("option", { name: /^Paid workspace/ })).toBeVisible();
  await expect(page.getByText(/Nothing matches/)).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("the right panel's tab and the open waiting item are in the address: a reload lands in the same place, and old addresses still open", async ({ page }) => {
  await page.getByRole("tab", { name: /^Activity/ }).click();
  await expect(page).toHaveURL(/#\/p\/strelva\?tab=activity$/);
  await page.reload();
  await expect(page.getByRole("tab", { name: /^Activity/ })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("button", { name: /^To look at:/ }).click();
  await page.getByRole("region", { name: "Inbox" }).getByRole("button").first().click();
  await expect(page).toHaveURL(/inbox=/);
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Waiting on you" })).toBeVisible();

  await page.goto("/#/p/strelva");
  await expect(page.getByRole("dialog", { name: "Waiting on you" })).toBeHidden();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
});

test("Settings opens from the portfolio home, with a product's tools to pick", async ({ page }) => {
  await page.goto("/#/");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page).toHaveURL(/#\/s\/settings$/);
  const sheet = page.getByRole("dialog", { name: "Settings" });
  await expect(sheet.getByRole("region", { name: "Tools" })).toBeVisible();
  await expect(sheet.getByRole("region", { name: "You" })).toBeVisible();
});

test("there's one board: no GTM switcher, no checkpoints, and replay stays in ⌘K", async ({ page }) => {
  await expect(page.getByRole("button", { name: /^GTM:/ })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "GTMs" })).toHaveCount(0);
  await page.getByRole("tab", { name: /^Activity/ }).click();
  await expect(page.getByRole("button", { name: "Replay today" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Checkpoints" })).toHaveCount(0);
  await page.getByRole("button", { name: "Find", exact: true }).click();
  for (const gone of ["Compare GTMs", "Checkpoints", "Save a checkpoint", "Fork this GTM"]) {
    await page.getByRole("combobox").fill(gone);
    await expect(page.getByRole("option", { name: new RegExp(`^${gone}`) })).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /^Claude/ }).click();
});

test("a board with no frames lays itself out into frames once when it opens, quietly, and ⌘Z puts it back", async ({ page }) => {
  // This test's own first visit: nothing says the board was laid out yet.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("laid-out-cleared")) {
      localStorage.removeItem("tract:laid-out:strelva");
      sessionStorage.setItem("laid-out-cleared", "1");
    }
  });
  const before = readFileSync(FILE, "utf8");
  const layout = () => readFileSync(FILE, "utf8").split(/^layout:/m)[1] ?? "";
  try {
    // The fixture as shipped (tests before this one may have tidied it).
    writeFileSync(FILE, original);
    await page.reload();
    await expect.poll(() => readFileSync(FILE, "utf8").includes("layout:"), { timeout: 5000 }).toBe(true);
    const tidied = layout();
    // Its cards go into the frames they belong in, the promise first.
    await expect.poll(() => readFileSync(FILE, "utf8").includes("label: What we promise"), { timeout: 5000 }).toBe(true);
    expect(readFileSync(FILE, "utf8")).toContain("label: Who buys");
    // The person didn't do it: no toast, and Activity says Tract did.
    await expect(page.getByText("Tidied the board")).toHaveCount(0);
    await page.getByRole("tab", { name: "Activity" }).click();
    // The newest entry is Tract's, not "You moved 21 cards".
    await expect(page.getByText(/laid out the board/).first()).toBeVisible();
    // One step to undo, like any edit.
    await page.locator('[aria-label^="The board."]').click({ position: { x: 20, y: 400 } });
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => layout() !== tidied, { timeout: 5000 }).toBe(true);
    await page.waitForTimeout(1000);
    const undone = layout();
    // Once tried, never again on its own.
    await page.reload();
    await expect(cardNamed(page, "Agency owners")).toBeVisible();
    await page.waitForTimeout(800);
    expect(layout()).toBe(undone);
  } finally {
    writeFileSync(FILE, before);
  }
});
