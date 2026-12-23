// What the product becomes (docs/adr/0032): an agent proposes the line, it waits and steers nobody, the
// person's yes in the app puts it in front of the next agent's session and run. Then the Product view: the
// same thinking as a shape that shifts, as what each part turns into, and as versions side by side.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator } from "@playwright/test";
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
  // From the phone's Product sheet, Decide brings that item up, whichever one was showing.
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "What it could become" }).click();
  await page.getByRole("button", { name: "Decide" }).click();
  await expect(page.getByRole("region", { name: "Waiting on you" }).getByText(BECOMES)).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 900 });
  await panel.getByRole("button", { name: /^(Yes|Accept|Approve|Agree|Keep)/ }).first().click();

  await expect.poll(() => readFileSync(FILE, "utf8").includes(BECOMES), { timeout: 10_000 }).toBe(true);
  const brief = session();
  expect(brief).toContain(BECOMES);
  expect(await call("begin_run", { prompt: "write the landing page" })).toContain(BECOMES);
});

const AREAS = [
  { id: "rent", name: "Rent", today: "Reminders go out and replies are logged.", becomes: "Paid without anyone asking.", fate: "grows" },
  { id: "repairs", name: "Repairs", today: "Not here.", becomes: "A broken boiler is booked before the landlord hears of it.", fate: "new" },
  { id: "messages", name: "Messages", today: "Every text and email in one list.", becomes: "Only the ones that need a person.", fate: "fades" },
  { id: "tenants", name: "Tenants", today: "A name and a phone number.", becomes: "How each tenancy is going.", fate: "grows" },
  { id: "reports", name: "Reports", today: "A PDF each month.", becomes: "Part of how each tenancy is going.", fate: "merges", into: "tenants" },
  { id: "approvals", name: "Approvals", today: "One yes for each message.", becomes: "One yes for each kind of decision.", fate: "stays" },
];

test("the Product view: asks for the thinking, then shows it as a shape, a change and versions", async ({ page }) => {
  writeFileSync(FILE, before);
  await call("propose_product", {
    line: { today: TODAY, becomes: BECOMES },
    areas: AREAS,
    dive: { area: "repairs", really: "They are being texted at 11pm about a leak.", fullest: "They read about it once it's fixed.", changes: "Rent and Repairs share one record of the tenancy.", breaks: "Tenants may not trust a plumber they didn't pick." },
    ideas: [
      { says: "Tenants pick the repair slot themselves", area: "repairs", does: "fits", why: "It ends the back and forth." },
      { says: "A marketplace of landlords", does: "fights", why: "They don't want to meet other landlords.", is: "turned-down" },
    ],
  });
  const open = (await gtm.truth.proposals(P)).find((x) => x.kind === "line" && x.status === "open");
  if (open) await gtm.truth.decide(open.id, "accepted");
  await call("branch_from_main", { name: "Letting agents", version: "Runs a letting agent's whole book, under their name", promise: "Take on fifty more homes without hiring", buyer: "Letting agents with 50 to 300 homes", price: "$3 per home a month", find: "letting agents saying they can't take on more homes" });

  await page.goto("/#/p/strelva");
  await page.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: "Product" }).click();
  const view = page.getByRole("region", { name: "Product", exact: true });
  await expect(view.getByRole("heading", { name: BECOMES })).toBeVisible();
  const shot = async (name: string) => (await page.waitForTimeout(600), page.screenshot({ path: `${RUN_DIR}product-${name}.png` }));
  await shot("shape");

  // Today: what isn't built yet is gone, what joins another is still there.
  await view.getByRole("radio", { name: "Today" }).click();
  await expect(view.getByRole("heading", { name: TODAY })).toBeVisible();
  await expect(view.getByRole("button", { name: /^Reports/ })).toBeVisible();
  await expect(view.getByRole("button", { name: /^Repairs/ })).toHaveCount(0);
  await shot("shape-today");
  await view.getByRole("radio", { name: "Becoming" }).click();
  await expect(view.getByRole("button", { name: /^Reports/ })).toHaveCount(0);
  await view.getByRole("button", { name: /^Repairs/ }).click();
  await expect(view.getByRole("region", { name: "Repairs" }).getByText("They are being texted at 11pm about a leak.")).toBeVisible();
  await shot("shape-open");

  await view.getByRole("radio", { name: "Change" }).click();
  await expect(view.getByRole("list", { name: "Today" }).getByRole("listitem")).toHaveCount(5);
  await expect(view.getByRole("list", { name: "Becoming" }).getByRole("listitem")).toHaveCount(4);
  await view.getByRole("list", { name: "Today" }).getByRole("button", { name: /^Reports/ }).click();
  await expect(view.getByRole("region", { name: "Reports" }).getByText("Joins Tenants")).toBeVisible();
  await shot("change");

  await view.getByRole("radio", { name: "Versions" }).click();
  await expect(view.getByRole("columnheader", { name: /Runs a letting agent's whole book/ })).toBeVisible();
  await expect(view.getByRole("region", { name: "Turned down" }).getByText("A marketplace of landlords")).toBeVisible();
  await shot("versions");
  // The choice stays.
  await page.reload();
  await expect(view.getByRole("radio", { name: "Versions" })).toHaveAttribute("aria-checked", "true");

  // The tabs fit beside the branch and the pill on the narrowest wide screen.
  await page.setViewportSize({ width: 1024, height: 760 });
  await shot("laptop");
  const edges = async (l: Locator) => {
    const b = await l.boundingBox();
    return b ? [b.x, b.x + b.width] : [0, 0];
  };
  const [tabs, tabsEnd] = await edges(page.getByRole("radiogroup", { name: "Layout" }));
  expect((await edges(page.getByRole("button", { name: /^Branch:/ })))[1]).toBeLessThanOrEqual(tabs ?? 0);
  expect((await edges(page.getByRole("button", { name: /^Waiting on you and checks:/ })))[0]).toBeGreaterThanOrEqual(tabsEnd ?? 0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "What it could become" }).click();
  await shot("versions-phone");
  await view.getByRole("radio", { name: "Change" }).click();
  await shot("change-phone");
  await view.getByRole("radio", { name: "Shape" }).click();
  await shot("shape-phone");
  await view.getByRole("button", { name: /^Tenants/ }).click();
  await expect(view.getByRole("region", { name: "Tenants" }).getByRole("heading")).toBeInViewport();
  await shot("open-phone");
  await page.setViewportSize({ width: 1440, height: 900 });

  // Only an idea turned down, with no line or parts: it still shows.
  writeFileSync(FILE, before);
  await call("propose_product", { ideas: [{ says: "A marketplace of landlords", does: "fights", why: "They don't want to meet other landlords.", is: "turned-down" }] });
  await page.goto("/#/p/strelva");
  await page.reload();
  await view.getByRole("radio", { name: "Versions" }).click();
  await expect(view.getByRole("region", { name: "Turned down" })).toBeVisible();

  // Nothing thought through yet: one button asks for it.
  writeFileSync(FILE, before);
  await page.goto("/#/p/strelva");
  await page.reload();
  await expect(view.getByRole("button", { name: "Think it through" })).toBeVisible();
  await shot("empty");
});
