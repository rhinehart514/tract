// Thinking on the board: Claude's comments in the margin with the one thing they offer, lines that
// say what two cards mean to each other, and the same board as a Map, a Flow, a Tree and a List,
// in Think or Run (docs/intent.md).
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import type { Architecture, ArchNode } from "../src/core/types.ts";
import { connectStore } from "../src/shared/storehost.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
let before = "";

test.beforeAll(async () => {
  before = readFileSync(FILE, "utf8");
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  type Tool = { handler: (a: unknown) => Promise<unknown> };
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const now = await gtm.truth.architecture("strelva");
  const note = (id: string, label: string, extra: Partial<ArchNode> = {}): ArchNode => ({ id, kind: "note", status: "idea", label, at: [2000, 200], ...extra });
  const next: Architecture = {
    ...now,
    nodes: [
      ...now.nodes,
      note("c-opening", "4 agencies asked if it works with Codex. It does, and no page says so.", { by: "claude", on: "mcp-registry", act: "Make the listing" }),
      note("c-loose", "Nothing on the board asks for Slack. New intent, or a detour?", { by: "claude" }),
    ],
    edges: [...now.edges, { from: "agents", to: "mcp-registry", label: "opening", says: "asked · already true · not said" }],
  };
  await (tools.propose_architecture as Tool).handler({ product: "strelva", description: "Thought on the board.", architecture: next, agent: "Claude" });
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
  await page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: "List" }).click();
  const raised = page.getByRole("region", { name: "Claude raised" });
  await expect(raised).toBeVisible();
  // The opening is ranked first and says it's one.
  await expect(raised.getByRole("button").first()).toContainText("Opening");
  await expect(raised.getByRole("button", { name: "Make the listing" })).toBeVisible();
  await raised.getByRole("button", { name: "Clear" }).click();
  await expect.poll(() => readFileSync(FILE, "utf8").includes("- id: c-loose"), { timeout: 10_000 }).toBe(false);
  await expect(page.getByRole("region", { name: "Notes" }).or(page.getByRole("region", { name: "Ideas" })).first()).toBeVisible();
});

test("Think quiets the numbers; Flow and Tree place the same cards and remember the choice", async ({ page }) => {
  await page.goto("/#/p/strelva");
  const mode = page.getByRole("radiogroup", { name: "Mode" });
  await mode.getByRole("radio", { name: "Think" }).click();
  await expect(mode.getByRole("radio", { name: "Think" })).toHaveAttribute("aria-checked", "true");
  const layout = page.getByRole("radiogroup", { name: "Layout" });
  await layout.getByRole("radio", { name: "Flow" }).click();
  // The comment hangs on the board, as Claude talking, with its one offer.
  await expect(page.getByRole("group", { name: /^Claude: 4 agencies asked/ })).toBeVisible();
  await layout.getByRole("radio", { name: "Tree" }).click();
  await expect(page.locator("#card-mcp-registry")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: "Tree" })).toHaveAttribute("aria-checked", "true");
});
