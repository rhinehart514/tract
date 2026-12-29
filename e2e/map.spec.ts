// The map: every loop in every business on one canvas. Another client draws the loops and plays the
// agent; the yes is given on the map itself.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Thing } from "../src/protocol/types.ts";

const BASE = `http://127.0.0.1:${PORT}`;
const SHOP = "map-shop";
const DRAWING = `flowchart LR
  s(["signal: Someone signs up / waitlist"])
  w[["agent: Writer / Write a first hello / as they come / asks first"]]
  h(["signal: Warm lead / demo.example/warm"])
  s --> w
  w --> h`;
const WARM = `flowchart LR
  s(["signal: Warm lead / demo.example/warm"])
  y["yes: Call them"]
  s --> y`;

const agent = async (request: APIRequestContext) => {
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name: "Map bot" } })).json()) as { token: string };
  return { bot: createClient({ url: `${BASE}/tract/v0`, token, key: k.key.privateKey }), sign: k.key.privateKey };
};
let bot: Client;

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  for (const [id, name] of [[SHOP, "Map Shop"], ["map-door", "Map Door"]] as const) {
    cpSync(new globalThis.URL("../tests/fixtures/strelva", import.meta.url), `${RUN_DIR}${id}`, { recursive: true });
    const file = `${RUN_DIR}${id}/strelva.tract`;
    writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", `product: ${id}`).replace(/name: Strelva/, `name: ${name}`));
    expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}${id}` } })).ok()).toBe(true);
  }
  const a = await agent(request);
  bot = a.bot;
  const want = async (act: string, input: Record<string, unknown>, on?: string) => {
    const [r] = await bot.say({ id: newId(), space: SHOP, is: "want", act, input, ...(on ? { on } : {}) });
    if (!r) throw new Error("no receipt");
    return r;
  };
  for (const [id, name, text] of [["welcome", "Welcome", DRAWING], ["close", "Close the warm ones", WARM]] as const) {
    expect((await want("draw", { id, name, text })).was).toBe("done");
    const r = await want("turn-on", { text, a_day: 20, spend: 5, until: addDays(localDay(), 30) }, `${SHOP}/flow/${id}`);
    if (r.was !== "waiting") throw new Error(`turn-on: ${r.was}`);
    const [yes] = await bot.say({ id: newId(), space: SHOP, is: "answer", to: r.at, yes: true, digest: r.digest, signed: await signAnswer(a.sign, { to: r.at, yes: true, digest: r.digest }) });
    expect(yes?.was).toBe("done");
  }
  for (const who of ["Ada", "Ben", "Cam"]) await bot.say({ id: newId(), space: SHOP, is: "saw", from: "demo.example", event: { sort: "waitlist", says: `${who} signed up`, who, key: newId() } });
  let wake: Thing | undefined;
  await expect.poll(async () => (wake = (await bot.look({ at: `${SHOP}/flow/welcome`, kind: "wake" })).groups[0]?.things[0]), { timeout: 20_000 }).toBeTruthy();
  const on = wake?.at ?? "";
  await want("take", {}, on);
  expect((await want("hand-back", { says: "Wrote a hello.", words: "Happy to show you on Friday. What time suits?" }, on)).was).toBe("done");
  await expect.poll(async () => (await bot.look({ at: SHOP, kind: "waiting" })).groups[0]?.things.filter((t) => t.asks?.act === "go-on").length, { timeout: 20_000 }).toBe(1);
});

const shot = (page: Page, name: string) => page.screenshot({ path: `${RUN_DIR}map-${name}.png` });
const clean = async (page: Page) => {
  const found = await new AxeBuilder({ page }).analyze();
  expect(found.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
};
const card = (page: Page, name: string) => page.locator(`[data-loop="${SHOP}/flow/${name}"]`);
const zoom = async (page: Page) => Number(await page.locator("[data-map]").getAttribute("data-zoom"));

test("every loop on one canvas, into one until it's the drawing, and out again", async ({ page }) => {
  await page.goto("/#/map");
  await expect(card(page, "welcome")).toContainText("Welcome");
  await expect(card(page, "close")).toBeVisible();
  await expect(page.locator('[data-area="map-door"]')).toContainText("Map Door");
  await shot(page, "rest");
  await clean(page);
  const far = await zoom(page);
  await card(page, "welcome").click();
  await expect(page.locator("[data-box]")).toHaveCount(3);
  await expect(page).toHaveURL(/#\/map/);
  await shot(page, "in");
  await clean(page);
  await page.getByRole("button", { name: "Back to the map" }).click();
  await expect(page.locator("[data-box]")).toHaveCount(0);
  await page.getByRole("button", { name: "Fit it all in" }).click();
  await expect.poll(() => zoom(page)).toBeLessThan(far * 1.2);
});

test("a person is opened, and the yes is given on them", async ({ page }) => {
  await page.goto("/#/map");
  await page.getByRole("group", { name: "Most worth fixing" }).getByRole("button", { name: "Answer" }).click();
  const read = page.getByRole("group", { name: "What you're saying yes or no to" });
  await expect(read).toContainText("Happy to show you on Friday");
  await expect(page.getByRole("list", { name: "Every step so far" })).toContainText("Wrote a hello.");
  await shot(page, "person");
  await clean(page);
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.getByRole("region", { name: "Yours to post" })).toContainText("Happy to show you on Friday");
  await expect(read).toHaveCount(0);
  await shot(page, "post");
  // They're theirs to post: only when they say so does it move on.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const post = page.getByRole("region", { name: "Yours to post" });
  await post.getByRole("button", { name: "Copy", exact: true }).click();
  await post.getByRole("button", { name: "Yes, posted" }).click();
  await expect(post).toHaveCount(0);
});

test("by keyboard, and as a list", async ({ page }) => {
  await page.goto("/#/map");
  await card(page, "welcome").focus();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "close")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-box]")).toHaveCount(2);
  await page.goto("/#/");
  await page.keyboard.press("m");
  await expect(page).toHaveURL(/#\/map/);
  const list = page.getByRole("navigation", { name: "The map as a list" });
  await expect(list).toContainText("Map Shop");
  await expect(list).toContainText("Close the warm ones");
});

test("a new loop is asked for in a sentence", async ({ page }) => {
  await page.goto("/#/map");
  await card(page, "welcome").click({ modifiers: ["Shift"] });
  await expect(card(page, "welcome")).toHaveAttribute("aria-pressed", "true");
  const say = page.getByRole("textbox", { name: "Say what should happen in Map Shop" });
  await say.fill("When they reply, thank them");
  await say.press("Enter");
  // No agent runs here, so it says so.
  await expect(page.getByRole("status").filter({ hasText: "No agent can start from here" })).toBeVisible();
  await shot(page, "said");
  await clean(page);
});

test("a business dragged by hand stays there", async ({ page }) => {
  await page.goto("/#/map");
  const area = page.locator('[data-area="map-door"]');
  const was = await area.boundingBox();
  if (!was) throw new Error("no area");
  await page.mouse.move(was.x + 60, was.y + 14);
  await page.mouse.down();
  await page.mouse.move(was.x + 60, was.y + 214, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await area.boundingBox())?.y ?? 0).toBeGreaterThan(was.y + 100);
  const kept = await page.evaluate(() => localStorage.getItem("tract:map:moved"));
  expect(kept).toContain("map-door");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("one business wide, and nothing off the side", async ({ page }) => {
    await page.goto("/#/map");
    await expect(page.locator("[data-area]").first()).toBeVisible();
    await page.waitForTimeout(600);
    const widths = await page.locator("[data-area]").evaluateAll((all) => all.map((a) => a.getBoundingClientRect()).filter((r) => r.right > 0 && r.left < 390).map((r) => r.width));
    expect(Math.max(...widths)).toBeGreaterThan(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const name of ["Back to Everything", "Try all"]) {
      const b = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect((b?.x ?? 0) + (b?.width ?? 0), name).toBeLessThanOrEqual(390);
    }
    await shot(page, "phone");
    await clean(page);
  });
});
