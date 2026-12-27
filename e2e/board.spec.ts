// The board, end to end, against the Strelva fixture: what a person does on the canvas and what
// they see when the .tract file changes underneath them (as when Claude edits it over MCP).
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
// A card's face, by its name (its sentence follows in the same button).
const cardNamed = (page: Page, label: string) => page.getByRole("button", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`) });
// A click docks the card above the box; Details opens its inspector.
const openCard = async (page: Page, label: string) => {
  await cardNamed(page, label).first().click();
  await page.getByRole("region", { name: `Picked: ${label}` }).getByRole("button", { name: "Details" }).click();
};

let original = "";
test.beforeAll(async ({ request }) => {
  const r = await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } });
  expect(r.ok()).toBe(true);
  original = readFileSync(FILE, "utf8");
});
// Leave the file as it was found, for the specs that run after this one.
test.afterAll(() => writeFileSync(FILE, original));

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

test("a card docks above the box, opens its editor beside it, and looking writes nothing", async ({ page }) => {
  const sent = writes(page);
  await cardNamed(page, "Agency owners").click();
  // Picked, it docks above the box with Claude's four moves; the thread stays.
  const dock = page.getByRole("region", { name: "Picked: Agency owners" });
  await expect(dock.getByRole("button")).toHaveCount(5);
  await expect(page.getByRole("complementary", { name: "Claude" })).toBeVisible();
  await dock.getByRole("button", { name: "Details" }).click();
  const editor = page.getByRole("complementary", { name: /Agency owners/ });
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

test("what waits on you leads the rail, and opens in it", async ({ page }) => {
  // One rail, no tabs: what waits on you sits above Claude's thread.
  const inbox = page.getByRole("complementary", { name: "Claude" }).getByRole("region", { name: "Waiting on you" });
  const first = inbox.getByRole("button").first();
  await expect(first).toBeVisible();
  // The row is a few words; the panel has the full wording and the actions.
  await first.click();
  const panel = page.getByRole("complementary", { name: "Waiting on you" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button").first()).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
});

test("the product menu and the rail's waiting list count one thing, and the pill only the checks", async ({ page }) => {
  // The pill counts the checks; what waits on you is in the rail, so it isn't counted twice.
  await expect(page.getByRole("button", { name: /^Waiting on you and checks: ((\d+ waiting on you( · \d+ checks?)?)|\d+ checks? to look at|All clear)(, \d+ failing)?$/ })).toBeVisible();
  const waiting = page.getByRole("region", { name: "Waiting on you" });
  const heading = await waiting.getByRole("heading").textContent();
  const inbox = Number(/· (\d+)/.exec(heading ?? "")?.[1] ?? 0);
  expect(inbox).toBeGreaterThan(0);
  await expect(waiting.getByRole("listitem")).toHaveCount(inbox);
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
  const ws = await (await request.get("/api/products/strelva/workspace")).json();
  const original = ws.architecture;
  const extra = Array.from({ length: 60 }, (_, i) => ({ id: `bulk-${i}`, kind: "surface", label: `Bulk page ${i} with a longer name that wraps onto two lines`, status: "idea", surface: "owned", at: [1400 + (i % 6) * 300, (Math.floor(i / 6)) * 140] }));
  try {
    const put = await request.put("/api/products/strelva/architecture", { data: { architecture: { ...original, nodes: [...original.nodes, ...extra] } } });
    expect(put.ok()).toBe(true);
    // The board's own widgets (the bet) aren't cards.
    await expect(page.locator('[data-card]:not([data-card^="w:"])')).toHaveCount(original.nodes.length + 60, { timeout: 5000 });
    const t0 = Date.now();
    await page.keyboard.press("Shift+1");
    await openCard(page, "Bulk page 59");
    await expect(page.getByRole("complementary", { name: /Bulk page 59/ })).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(1500);
    await page.keyboard.press("Escape");
  } finally {
    await request.put("/api/products/strelva/architecture", { data: { architecture: original } });
  }
});

test("an empty board offers one thing: draft it from the code", async ({ page, request }) => {
  const ws = await (await request.get("/api/products/strelva/workspace")).json();
  const original = ws.architecture;
  try {
    await request.put("/api/products/strelva/architecture", { data: { architecture: { nodes: [], edges: [] } } });
    await expect(page.getByRole("button", { name: "Draft from the code" })).toBeVisible({ timeout: 5000 });
    await expect(page.locator("[data-card]")).toHaveCount(0);
  } finally {
    await request.put("/api/products/strelva/architecture", { data: { architecture: original } });
  }
  await expect(cardNamed(page, "Agency owners")).toBeVisible({ timeout: 5000 });
});

// Edits and Claude's changes never erase each other.

const fileHas = (text: string) => readFileSync(FILE, "utf8").includes(text);

test("undo takes back your edit and keeps Claude's change made after it", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    await openCard(page, "Agency owners");
    const name = page.getByRole("complementary", { name: /Agency owners/ }).getByLabel("Name");
    await name.fill("Agency owners U1");
    await name.press("Enter");
    // A group of buyers lives once, as a subject: the card's new name is the subject's.
    await expect.poll(() => fileHas("name: Agency owners U1")).toBe(true);
    writeFileSync(FILE, readFileSync(FILE, "utf8").replace("name: Coding agents\n", "name: Coding agents by Claude\n"));
    await expect(cardNamed(page, "Coding agents by Claude")).toBeVisible({ timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => fileHas("name: Agency owners\n")).toBe(true);
    expect(fileHas("name: Coding agents by Claude")).toBe(true);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("a save from a board that missed a change writes only its own edit", async ({ request }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    const stale = (await (await request.get("/api/products/strelva/workspace")).json()).architecture;
    writeFileSync(FILE, before.replace(/(label|name): Coding agents\n/, "$1: Coding agents by Claude\n"));
    const mine = { ...stale, nodes: stale.nodes.map((n: { label: string }) => (n.label === "Freelance developers" ? { ...n, label: "Freelancers S1" } : n)) };
    expect((await request.put("/api/products/strelva/architecture", { data: { architecture: mine, base: stale } })).ok()).toBe(true);
    expect(fileHas("name: Freelancers S1")).toBe(true);
    expect(fileHas("name: Coding agents by Claude")).toBe(true);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("fast edits land in order: the last one wins", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    await openCard(page, "Agency owners");
    const name = page.getByRole("complementary", { name: /Agency owners/ }).getByLabel("Name");
    for (let i = 1; i <= 6; i++) {
      await name.fill(`Agency owners R${i}`);
      await name.press("Enter");
      await name.focus();
    }
    await expect.poll(() => fileHas("name: Agency owners R6"), { timeout: 5000 }).toBe(true);
    await page.waitForTimeout(1500);
    expect(fileHas("name: Agency owners R6")).toBe(true);
    await expect(name).toHaveValue("Agency owners R6");
  } finally {
    writeFileSync(FILE, before);
  }
});

test("fast arrow nudges all count, and undo takes the burst back in one go", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  const xOf = async () => {
    const w = await (await page.request.get("/api/products/strelva/workspace")).json();
    return (w.architecture.nodes as { label: string; at?: [number, number] }[]).find((n) => n.label === "Coding agents")?.at?.[0];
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
  const ws = await (await request.get("/api/products/strelva/workspace")).json();
  const original = ws.architecture;
  const draft = page.getByRole("button", { name: "Draft from the code" });
  try {
    await request.put("/api/products/strelva/architecture", { data: { architecture: { nodes: [], edges: [] } } });
    await draft.click();
    // Running (Claude Code installed here) or open (waiting for an agent on tract mcp): either way it says so.
    const drafting = page.getByRole("status").filter({ hasText: /Claude (is reading your code|is starting to read your code)|No agent is connected/ });
    await expect(drafting).toBeVisible({ timeout: 5000 });
    await expect(draft).toHaveCount(0);
    await page.reload();
    await expect(drafting).toBeVisible({ timeout: 5000 });
    await expect(draft).toHaveCount(0);
    // No agent here: the starters stay, the one thing to type is there to copy, and Cancel withdraws the ask.
    const waiting = page.getByRole("region", { name: "Waiting for an agent" });
    await expect(waiting.getByText("Answer my open Tract requests")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add the first card" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Who you sell to" })).toBeVisible();
    await waiting.getByRole("button", { name: "Cancel" }).click();
    await expect(draft).toBeVisible({ timeout: 5000 });
    await page.reload();
    await expect(draft).toBeVisible({ timeout: 5000 });
  } finally {
    const now = await (await request.get("/api/products/strelva/workspace")).json();
    for (const r of now.requests as { id: number; asked: string; status: string }[]) if (r.asked === "Draft from the code" && (r.status === "open" || r.status === "running")) await request.delete(`/api/requests/${r.id}`);
    await request.put("/api/products/strelva/architecture", { data: { architecture: original } });
  }
  await expect(cardNamed(page, "Agency owners")).toBeVisible({ timeout: 5000 });
});

test("a fact that lost its proof: ask Claude to fix it, or drop it", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  const fact = /says: Works with Claude Code, Codex or Cursor/;
  expect(before).toMatch(fact);
  try {
    writeFileSync(FILE, before.replace("proof: DECISIONS.md#Claude Code, Codex, Cursor", "proof: DECISIONS.md#A phrase nothing has any more"));
    // Below 1024px what waits on you is a deck; "See all" shows the list, every row with its actions.
    await page.setViewportSize({ width: 800, height: 900 });
    await page.getByRole("button", { name: "See all" }).click();
    const row = page.getByRole("listitem").filter({ hasText: "“Works with Claude Code, Codex or Cursor” has no proof" });
    await expect(row).toBeVisible({ timeout: 5000 });
    await expect(row.getByRole("button", { name: "Ask Claude to fix it" })).toBeVisible();
    await row.getByRole("button", { name: "Drop it" }).click();
    // Dropped, never deleted: it leaves the facts and keeps its history under `dropped`.
    const live = () => readFileSync(FILE, "utf8").split(/^dropped:/m);
    // Held a few seconds with Undo in the toast before it's sent.
    await expect(page.getByText(/^Dropp(ing…|ed)$/)).toBeVisible();
    await expect.poll(() => fact.test(live()[0] ?? ""), { timeout: 12000 }).toBe(false);
    expect(fact.test(live()[1] ?? "")).toBe(true);
    await expect(row).toHaveCount(0, { timeout: 5000 });
  } finally {
    writeFileSync(FILE, before);
  }
});

// The interaction layer: keys, in-place edits, Claude's ghosts, and the board zoomed out.

test("double-click edits a card where it sits; Enter saves it", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    await cardNamed(page, "Guides").first().dblclick();
    const name = page.getByLabel("Card name");
    await expect(name).toBeFocused();
    await name.fill("Guides for agency owners");
    await name.press("Enter");
    await expect.poll(() => readFileSync(FILE, "utf8").includes("label: Guides for agency owners"), { timeout: 5000 }).toBe(true);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("Tab keeps Claude's change: its ghost cards go solid", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    // Mark Claude's last change as not kept yet, the way it lands.
    writeFileSync(FILE, before.replace(/\n {4}settled: true/g, ""));
    await expect(page.getByRole("note").filter({ hasText: "Tab keeps" })).toBeVisible({ timeout: 5000 });
    await page.mouse.click(700, 120);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("note").filter({ hasText: "Tab keeps" })).toBeHidden({ timeout: 5000 });
    await expect.poll(() => readFileSync(FILE, "utf8").includes("settled: true"), { timeout: 5000 }).toBe(true);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("zoomed out, frames read as their totals; ? lists the keys", async ({ page }) => {
  await page.keyboard.press("/");
  await page.keyboard.type("Tidy");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Find anything" })).toBeHidden();
  // Tidy fits the new layout in view, easing; let it land before zooming.
  await page.waitForTimeout(800);
  // Focus the board itself: a click could land on a section, which opens it.
  const board = page.getByLabel(/^The board\./);
  await board.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ControlOrMeta+Minus");
  await expect(page.getByText(/^\d+ cards?$/).first()).toBeVisible({ timeout: 5000 });
  await page.keyboard.press("Shift+Digit1");
  await board.focus();
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keys" })).toBeVisible();
});

test("⌘K finds a card by what it is, not only its name: price finds the paid step", async ({ page }) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill("price");
  await expect(page.getByRole("option", { name: /^Paid workspace/ })).toBeVisible();
  await expect(page.getByText(/Nothing matches/)).toHaveCount(0);
  await page.keyboard.press("Escape");
});

test("the right panel's tab and the open waiting item are in the address: a reload lands in the same place, and old addresses still open", async ({ page }) => {
  await page.getByRole("button", { name: /^Activity/ }).click();
  await expect(page).toHaveURL(/#\/p\/strelva\?tab=activity$/);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Activity/, pressed: true })).toBeVisible();

  await page.getByRole("button", { name: /^Activity/ }).click();
  await page.getByRole("region", { name: "Waiting on you" }).getByRole("button").first().click();
  await expect(page).toHaveURL(/inbox=/);
  await page.reload();
  await expect(page.getByRole("complementary", { name: "Waiting on you" })).toBeVisible();

  await page.goto("/#/p/strelva");
  await expect(page.getByRole("complementary", { name: "Waiting on you" })).toBeHidden();
  await expect(cardNamed(page, "Agency owners")).toBeVisible();
});

test("Settings opens from the portfolio home, with a product's tools to pick", async ({ page }) => {
  await page.goto("/#/waiting/boards");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page).toHaveURL(/#\/s\/settings$/);
  const sheet = page.getByRole("dialog", { name: "Settings" });
  await expect(sheet.getByRole("region", { name: "Tools" })).toBeVisible();
  await expect(sheet.getByRole("region", { name: "You" })).toBeVisible();
});

test("the top bar always says which branch is open; replay and checkpoints stay out of the way with one", async ({ page }) => {
  await expect(page.getByRole("button", { name: /^Branch:/ })).toBeVisible();
  await page.getByRole("button", { name: /^Activity/ }).click();
  await expect(page.getByRole("button", { name: "Replay today" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Checkpoints" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Activity/ }).click();
});

test("a board never sorted into sections lays itself out once when it opens, and Undo puts it back", async ({ page }) => {
  // This test's own first visit: nothing says the board was laid out yet.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("laid-out-cleared")) {
      localStorage.removeItem("tract:laid-out:strelva");
      sessionStorage.setItem("laid-out-cleared", "1");
    }
  });
  const before = readFileSync(FILE, "utf8");
  try {
    // The fixture as shipped: no sections yet (tests before this one may have tidied it).
    writeFileSync(FILE, original);
    await page.reload();
    await expect.poll(() => readFileSync(FILE, "utf8").includes("lane-"), { timeout: 5000 }).toBe(true);
    // One step to undo, like any edit: its toast says what happened, with Undo.
    await expect(page.getByText("Laid out by section")).toBeVisible();
    await page.getByRole("region", { name: "Notifications" }).getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(() => readFileSync(FILE, "utf8").includes("lane-"), { timeout: 5000 }).toBe(false);
    // Once tried, never again on its own.
    await page.reload();
    await expect(cardNamed(page, "Agency owners")).toBeVisible();
    await page.waitForTimeout(800);
    expect(readFileSync(FILE, "utf8").includes("lane-")).toBe(false);
  } finally {
    writeFileSync(FILE, before);
  }
});

test("a section still named for the old Map shows its section's name, so its name and question agree", async ({ page }) => {
  const before = readFileSync(FILE, "utf8");
  try {
    writeFileSync(FILE, before.replace(/^board:\n/m, "board:\n  frames:\n    - id: lane-0\n      label: Who\n      at: [-4000, -4000]\n      size: [12000, 12000]\n      area: intelligence\n"));
    await expect(page.getByText("Where can we win?").first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("Market", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Who", { exact: true })).toHaveCount(0);
  } finally {
    writeFileSync(FILE, before);
  }
});
