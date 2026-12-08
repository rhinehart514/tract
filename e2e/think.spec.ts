// Thinking on the board: Claude's comments on a card or frame with the one thing they offer, and the
// same board as a Map and a List, in Think or Run (docs/intent.md, docs/adr/0023).
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
let before = "";

test.beforeAll(async () => {
  before = readFileSync(FILE, "utf8");
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  await gtm.truth.register(`${RUN_DIR}strelva`);
  type Tool = { handler: (a: unknown) => Promise<unknown> };
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const call = (name: string, args: Record<string, unknown>) => (tools[name] as Tool).handler({ product: "strelva", agent: "Claude", ...args });
  // Claude thinking on the board through its own tools, as an agent over MCP does.
  await call("draw_line", { from: "agents", to: "mcp-registry", kind: "opening", says: "asked · already true · not said" });
  await call("comment_on_board", { text: "4 agencies asked if it works with Codex. It does, and no page says so.", on: "mcp-registry", act: "Make the listing" });
  await call("comment_on_board", { text: "Nothing on the board asks for Slack. New work for the bet, or a detour?", on: "agency-owners" });
});

test.afterAll(() => writeFileSync(FILE, before));

test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    localStorage.removeItem("tract:layout");
    localStorage.removeItem("tract:mode");
  });
});

test("Claude's comments lead the List, an opening says it's one, and Clear clears one", async ({ page }) => {
  await page.goto("/#/p/strelva");
  await page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: "List" }).click();
  const raised = page.getByRole("region", { name: "Claude raised" });
  await expect(raised).toBeVisible();
  // The opening says it's one.
  await expect(raised.getByRole("button", { name: /An opening for/ })).toBeVisible();
  await expect(raised.getByRole("button", { name: "Make the listing" })).toBeVisible();
  await raised.locator("div").filter({ hasText: "asks for Slack" }).getByRole("button", { name: "Clear" }).click();
  await expect.poll(() => readFileSync(FILE, "utf8").includes("asks for Slack"), { timeout: 10_000 }).toBe(false);
  await expect(page.getByRole("region", { name: "Comments" })).toBeVisible();
});

test("Think quiets the numbers; the layout is remembered", async ({ page }) => {
  await page.goto("/#/p/strelva");
  const mode = page.getByRole("radiogroup", { name: "Mode" });
  await mode.getByRole("radio", { name: "Think" }).click();
  await expect(mode.getByRole("radio", { name: "Think" })).toHaveAttribute("aria-checked", "true");
  // The comment hangs on the board, as Claude talking, with its one offer.
  await expect(page.getByRole("group", { name: /^Claude: 4 agencies asked/ })).toBeVisible();
  const layout = page.getByRole("radiogroup", { name: "Layout" });
  await layout.getByRole("radio", { name: "List" }).click();
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: "List" })).toHaveAttribute("aria-checked", "true");
});
