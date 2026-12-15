// Thinking on the board: Claude's comments in the margin with the one thing they offer, lines that
// say what two cards mean to each other, and the same board as a Map, a Flow, a Tree and a List,
// in Think or Run (docs/intent.md).
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
let before = "";

// Runs a ⌘K command by its label.
const command = async (page: Page, label: string) => {
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await page.getByRole("combobox").fill(label);
  await page.getByRole("option", { name: new RegExp(`^${label}`) }).first().click();
};

test.beforeAll(async () => {
  before = readFileSync(FILE, "utf8");
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  type Tool = { handler: (a: unknown) => Promise<unknown> };
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const call = (name: string, args: Record<string, unknown>) => (tools[name] as Tool).handler({ product: "strelva", agent: "Claude", ...args });
  // Claude thinking on the board through its own tools, as an agent over MCP does.
  await call("draw_line", { from: "agents", to: "mcp-registry", kind: "opening", says: "asked · already true · not said" });
  await call("comment_on_board", { text: "4 agencies asked if it works with Codex. It does, and no page says so.", on: "mcp-registry", act: "Make the listing" });
  await call("comment_on_board", { text: "Nothing on the board asks for Slack. New intent, or a detour?" });
});

test.afterAll(() => writeFileSync(FILE, before));

test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    localStorage.removeItem("tract:layout");
    localStorage.removeItem("tract:mode");
  });
});

test("Claude's comments lead the List, openings first, and Not now clears one", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await command(page, "Layout: List");
  const raised = page.getByRole("region", { name: "Claude raised" });
  await expect(raised).toBeVisible();
  // The opening is ranked first and says it's one.
  await expect(raised.getByRole("button").first()).toContainText("Opening");
  await expect(raised.getByRole("button", { name: "Make the listing" })).toBeVisible();
  await raised.getByRole("button", { name: "Clear" }).click();
  await expect.poll(() => readFileSync(FILE, "utf8").includes("asks for Slack"), { timeout: 10_000 }).toBe(false);
  await expect(page.getByRole("region", { name: "Notes" }).or(page.getByRole("region", { name: "Ideas" })).first()).toBeVisible();
});

test("Think quiets the numbers; Flow and Tree place the same cards and remember the choice", async ({ page }) => {
  await page.goto("/#/p/strelva");
  // The layouts and Think live in ⌘K; a chip in the top bar says which is on and takes it back.
  await command(page, "Think: quiet the numbers");
  await expect(page.getByRole("button", { name: "Back to running the board" })).toBeVisible();
  await command(page, "Layout: Flow");
  // The comment hangs on the board, as Claude talking, with its one offer.
  await expect(page.getByRole("group", { name: /^Claude: 4 agencies asked/ })).toBeVisible();
  await command(page, "Layout: Tree");
  await expect(page.locator("#card-mcp-registry")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Tree", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to the Map" })).toBeVisible();
});
