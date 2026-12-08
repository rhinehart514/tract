// Ship on a frame (docs/adr/0023): fork a frame with a different price from its right-click menu and type
// the new price where it's focused, open Ship, read the diff (the price, the copy in its frame before and
// after, billing against Stripe holding it, the file itself), fix Stripe, apply, see the GTM's price change
// and the approval lapse, and Undo in the toast put it all back. Seeded the way a tool and the person
// would, through the store the server uses.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { parse } from "yaml";
import { RUN_DIR } from "../playwright.config.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { buildServer } from "../src/mcp/server.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { updateDoc } from "../src/truth/files.ts";

const FILE = `${RUN_DIR}strelva/strelva.tract`;
const SHOTS = "docs/explorations/ux/shots";
const P = "strelva";
let before = "";
let gtm: Gtm;

type Tool = { handler: (args: Record<string, unknown>) => Promise<{ content: { text: string }[]; isError?: boolean }> };
// What a read-only Stripe tool returned, recorded the way an agent records it.
const stripe = async (cents: number) => {
  const t = (buildServer(gtm, { product: P }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
  const r = await t.record_price?.handler({ product: P, price: "price_1Pro", unit_amount: cents, currency: "usd", interval: "month", interval_count: 1, active: true, agent: "claude" });
  if (!r || r.isError) throw new Error(r?.content[0]?.text ?? "no record_price");
};
const price = async () => {
  const o = await gtm.truth.offer(P);
  const { page } = await gtm.truth.pages(P);
  return o.gtms.find((g) => g.id === page)?.price;
};
const hero = async () => (await gtm.assets.list(P)).find((a) => a.id === "ship-hero");

test.beforeAll(async ({ request }) => {
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  before = readFileSync(FILE, "utf8");
  gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }));
  updateDoc(FILE, (d) => {
    d.price = "$19 a month";
    d.facts.push({ id: "price.pro", says: "Pro is $19 a month", proof: "stripe:price_1Pro" });
  });
  await stripe(1900);
  await gtm.confirmClaim(P, "price.pro");
  // The person's pricing hero, approved, in a frame of its own in clear space right of the board.
  const a = await gtm.assets.save(P, "ship-hero", { kind: "hero", title: "One plan", body: "Every agency gets the whole of Strelva for {price}." });
  await gtm.assets.approve(P, a.id, a.hash);
  const base = await gtm.truth.architecture(P);
  const right = Math.max(...base.nodes.map((n) => (n.at?.[0] ?? 0) + 400), ...(base.frames ?? []).map((f) => f.at[0] + f.size[0])) + 200;
  const top = Math.min(...base.nodes.map((n) => n.at?.[1] ?? 0));
  const r = await gtm.truth.applyOps(P, {
    base: await gtm.truth.rev(P),
    by: "you",
    why: "",
    ops: [
      { op: "frame", frame: { id: "pricing", label: "Pricing", at: [right, top], size: [560, 460] } },
      { op: "add", card: { id: "ship-hero-card", kind: "copy", label: "", copy: "ship-hero", frame: "hero-desktop" }, place: { at: [right + 40, top + 30] } },
    ],
  });
  expect(r.ok).toBe(true);
  // The board is in the new shape now: no stored lines, no map cards.
  const board = (parse(readFileSync(FILE, "utf8")) as { board: { nodes: { kind: string }[]; edges?: unknown } }).board;
  expect(board.edges).toBeUndefined();
  expect([...new Set(board.nodes.map((n) => n.kind))].filter((k) => !["named", "copy", "fact", "number", "note"].includes(k))).toEqual([]);
});

test.afterAll(async () => {
  writeFileSync(FILE, before);
  await gtm.store.run("delete from stripe_prices where product = ?", P);
  await gtm.store.run("delete from race_steps where product = ? and race like ?", P, "pricing%");
  await gtm.close();
});

const shoot = async (page: Page, name: string) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test("fork a frame with a different price, read the diff, fix Stripe, apply, and undo", async ({ page }) => {
  await page.goto(`/#/p/${P}/b/ship-hero-card`);
  await expect(page.locator('[data-card="ship-hero-card"]')).toBeVisible();
  await page.keyboard.press("Escape");

  // Right-click the frame: fork it with a different price. The new frame's price is focused to type.
  await page.locator('[data-frame="pricing"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Fork with a different price" }).click();
  await expect(page.getByText("Forked the frame with a different price", { exact: true }).first()).toBeVisible();
  const value = page.getByRole("textbox", { name: "This frame's price" });
  await expect(value).toBeFocused();
  await expect(value).toHaveValue("$19 a month");
  await value.fill("$24 a month");
  await value.press("Enter");
  await expect.poll(async () => (await gtm.truth.architecture(P)).frames?.find((f) => f.id === "pricing-fork")?.values?.price).toBe("$24 a month");
  // The fork's copy reads its own price; the original still reads the GTM's.
  await expect(page.locator('[data-card="ship-hero-card-fork"]')).toContainText("$24 a month");
  // (An open proposal from another spec may show beside it as a tracked change, so only the amounts.)
  await expect(page.locator('[data-card="ship-hero-card"]')).toContainText("$19");
  await expect(page.locator('[data-card="ship-hero-card"]')).not.toContainText("$24");
  await shoot(page, "canvas-ship-fork");

  // Ship: the drawer shows what changes before anything does.
  await page.getByRole("group", { name: "Frame Pricing (fork): fork or ship" }).getByRole("button", { name: "Ship" }).click();
  const drawer = page.getByRole("dialog", { name: "Ship “Pricing (fork)”" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("region", { name: "Values" })).toContainText("$19 a month→$24 a month");
  const copy = drawer.locator('[data-copy="ship-hero-fork"]');
  await expect(copy).toContainText("Approval lapses until you read it again");
  await expect(copy).toContainText("$24 a month");
  // Billing holds it: the words will say $24, Stripe charges $19.
  await expect(drawer.locator('[data-billing="differs"]')).toContainText("Stripe charges $19 a month");
  await expect(drawer.locator('[data-hold="price"]')).toContainText("Stripe charges $19 a month");
  await expect(drawer.getByRole("button", { name: "Apply to the GTM" })).toBeDisabled();
  await expect(drawer.getByRole("button", { name: "Open a pull request" })).toBeDisabled();
  await expect(drawer).toContainText("1 thing holds it");
  await shoot(page, "canvas-ship-held");
  // The file itself, before and after.
  await drawer.locator('[data-file="strelva.tract"] summary').click();
  // The GTM takes the price as its own; the frame's own value goes.
  await expect(drawer.locator('[data-file="strelva.tract"] [data-line="add"]').filter({ hasText: "price: $24 a month" })).toHaveCount(1);
  await expect(drawer.locator('[data-file="strelva.tract"] [data-line="del"]').filter({ hasText: "price: $24 a month" })).toHaveCount(1);
  await drawer.locator('[data-file="strelva.tract"] [data-line="add"]').first().scrollIntoViewIfNeeded();
  await shoot(page, "canvas-ship-file");
  await drawer.locator('[data-file="strelva.tract"] summary').click();

  // Fix it where it lives: Stripe charges $24 now, and the person confirms the fact.
  await stripe(2400);
  await gtm.confirmClaim(P, "price.pro");
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("group", { name: "Frame Pricing (fork): fork or ship" }).getByRole("button", { name: "Ship" }).click();
  await expect(drawer.locator('[data-billing="matches"]')).toContainText("Stripe charges $24 a month");
  await expect(drawer.getByRole("region", { name: "Holding it" })).toHaveCount(0);
  await shoot(page, "canvas-ship-ready");

  const was = readFileSync(FILE, "utf8");
  await drawer.getByRole("button", { name: "Apply to the GTM" }).click();
  await expect(page.getByText("Shipped “Pricing (fork)” to the GTM", { exact: true }).first()).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(await price()).toBe("$24 a month");
  expect(await hero()).toMatchObject({ approved: null, lapsed: [{ id: "price", was: "$19 a month", now: "$24 a month" }] });
  expect((await gtm.truth.architecture(P)).frames?.find((f) => f.id === "pricing-fork")?.values).toBeUndefined();
  await expect(page.locator('[data-card="ship-hero-card"]')).toContainText("$24");

  // Undo in the toast puts the file back: the GTM's price, the frame's own value, the approval.
  await page.getByRole("button", { name: "Undo" }).last().click();
  await expect(page.getByText("Undid: Shipped Pricing (fork)", { exact: true }).first()).toBeVisible();
  expect(readFileSync(FILE, "utf8")).toBe(was);
  expect(await price()).toBe("$19 a month");
  expect((await hero())?.approved).not.toBeNull();
});
