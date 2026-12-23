// What the product becomes (docs/adr/0032): an agent proposes the line, it waits and steers nobody, the
// person's yes in the app puts it in front of the next agent's session and run.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";

const REPO = `${RUN_DIR}strelva`;
const FILE = `${REPO}/strelva.tract`;
const P = "strelva";
const TODAY = "Strelva lets a landlord's agent chase late rent and log every reply.";
const BECOMES = "Strelva runs the whole tenancy, and the landlord only makes the calls that need a person.";
type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }> };

let before = "";
let gtm: Gtm;
const call = async (name: string, args: Record<string, unknown>) => {
  const tools = (buildServer(gtm) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  return (await (tools[name] as Tool).handler({ product: P, agent: "Codex", ...args })).content.map((c) => c.text).join("\n");
};
const session = () =>
  execFileSync(process.execPath, [fileURLToPath(new URL("../bin/tract.mjs", import.meta.url)), "context"], { cwd: REPO, encoding: "utf8", env: { ...process.env, TRACT_DB: `${RUN_DIR}tract.db`, TRACT_STORE: `${RUN_DIR}tract.pg`, TRACT_YOU: `${RUN_DIR}you.tract` } });

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: REPO } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([]));
});
test.afterAll(async () => {
  writeFileSync(FILE, before);
  for (const t of ["activity", "agent_runs", "agent_requests"]) await gtm.store.run(`delete from ${t} where product = '${P}'`);
  await gtm.close();
});

test("an agent proposes what the product becomes, and only the person's yes puts it in front of every agent", async ({ page }) => {
  await call("propose_product", { line: { today: TODAY, becomes: BECOMES }, why: "Late rent is one of six things a landlord chases." });
  expect(session()).not.toContain(BECOMES);

  await page.goto("/#/p/strelva");
  const row = page.locator("aside, main").getByRole("region", { name: "Waiting on you" }).getByRole("button", { name: /Is this what your product is becoming/ });
  await row.click();
  const panel = page.getByRole("complementary", { name: "Waiting on you" });
  await expect(panel.getByText(TODAY).first()).toBeVisible();
  await expect(panel.getByText(BECOMES).first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${RUN_DIR}product-line.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  for (let i = 0; i < 6 && !(await page.getByText(BECOMES).first().isVisible()); i++) await page.getByRole("button", { name: /next/i }).first().click();
  await expect(page.getByText(BECOMES).first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${RUN_DIR}product-line-phone.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await panel.getByRole("button", { name: /^(Yes|Accept|Approve|Agree|Keep)/ }).first().click();

  await expect.poll(() => readFileSync(FILE, "utf8").includes(BECOMES), { timeout: 10_000 }).toBe(true);
  const brief = session();
  expect(brief).toContain(BECOMES);
  expect(await call("begin_run", { prompt: "write the landing page" })).toContain(BECOMES);
});
