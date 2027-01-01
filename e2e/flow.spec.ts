// A flow from start to finish: picked from a product, changed by hand, by keyboard and as text, undone,
// turned on with a yes, and then something happens and waits for one. The canvas is a client of the
// protocol like any other, so another client makes the thing happen and does the agent's part.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";
import type { Thing } from "../src/protocol/types.ts";

const BASE = `http://127.0.0.1:${PORT}`;
let bot: Client;

const agent = async (request: APIRequestContext): Promise<Client> => {
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name: "Helper bot" } })).json()) as { token: string };
  return createClient({ url: `${BASE}/tract/v0`, token, key: k.key.privateKey });
};

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  bot = await agent(request);
  // A second product, for putting one drawing in both.
  cpSync(new globalThis.URL("../tests/fixtures/strelva", import.meta.url), `${RUN_DIR}corner-shop`, { recursive: true });
  const file = `${RUN_DIR}corner-shop/strelva.tract`;
  writeFileSync(file, readFileSync(file, "utf8").replace("product: strelva", "product: corner-shop"));
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}corner-shop` } })).ok()).toBe(true);
});

const box = (page: Page, name: RegExp) => page.getByRole("group", { name });
const boxes = (page: Page) => page.locator("[data-box]");
const text = (page: Page) => page.getByRole("textbox", { name: "Drawing text" });
const drawing = async (at: string): Promise<string> => String((await bot.look({ at })).thing?.values?.find((v) => v.id === "drawing")?.value ?? "");
const shot = (page: Page, name: string) => page.screenshot({ path: `${RUN_DIR}flow-${name}.png` });
// Seen whole, the boxes are tiles: pressing one goes up to it, where there's something to change.
const near = async (page: Page, name: RegExp) => {
  await box(page, name).click();
  await expect(box(page, name).getByRole("button", { name: /^Remove/ })).toBeAttached();
};
const clean = async (page: Page) => {
  const found = await new AxeBuilder({ page }).analyze();
  expect(found.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
};
const AT = "strelva/flow/someone-has-the-problem";
const URL = "/#/in/strelva?at=flow%2Fsomeone-has-the-problem";

test("a new one is picked from the product and drawn", async ({ page }) => {
  await page.goto("/#/in/strelva");
  // A business with no drawing yet opens on being asked what it sells.
  await expect(page.getByRole("heading", { level: 1, name: /sell, and to whom\?$/ })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "What should happen" })).toBeFocused();
  await shot(page, "new");
  await clean(page);
  await page.getByRole("button", { name: /^Someone has the problem/ }).click();
  await expect(page).toHaveURL(/flow%2Fsomeone-has-the-problem/);
  await expect(boxes(page)).toHaveCount(7);
  await expect.poll(() => drawing(AT)).toContain("signal: Someone says they have the problem / found");
  await page.waitForTimeout(500);
  await shot(page, "drawn");
  await clean(page);
  // From then on the business opens on all of it, with this as a part, and its numbers are a step in.
  await page.goto("/#/in/strelva");
  await expect(page.locator('[data-part^="loop:"]')).toHaveCount(1);
  await page.getByRole("navigation", { name: "Where you are" }).getByRole("button").click();
  await page.getByRole("link", { name: "Where things stand" }).click();
  await expect(page).toHaveURL(/env%2Fstand/);
  await expect(page.getByRole("textbox", { name: "Say what you're after" })).toBeVisible();
  // Starting another business is asked for where there's a place to type it.
  await page.goto("/#/in/strelva");
  await page.getByRole("navigation", { name: "Where you are" }).getByRole("button").click();
  await page.getByRole("button", { name: "Start a business" }).click();
  await expect(page.getByRole("textbox", { name: "Say what you're after" })).toHaveValue("New business: ");
});

test("changed where it is, moved, joined, undone, and by keyboard", async ({ page }) => {
  await page.goto(URL);
  await near(page, /^Wait: /);
  await page.getByRole("button", { name: "More days to wait" }).click();
  await expect.poll(() => drawing(AT)).toContain("Give them time, 4");
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => drawing(AT)).toContain("Give them time, 3");

  // Moved by its name: kept in the text as a comment.
  const goal = box(page, /^Goal: /);
  await near(page, /^Goal: /);
  await page.waitForTimeout(800);
  const at = await goal.boundingBox();
  if (!at) throw new Error("no goal box");
  await page.mouse.move(at.x + 20, at.y + 20);
  await page.mouse.down();
  await page.mouse.move(at.x + 20, at.y + 80, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => drawing(AT)).toMatch(/%% at goal -?\d+ -?\d+/);

  // A line pulled to empty space adds what comes next.
  const plus = page.getByRole("button", { name: "Add what comes after Conversations" });
  const p = await plus.boundingBox();
  if (!p) throw new Error("no plus");
  await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
  await page.mouse.down();
  await page.mouse.move(p.x + 90, p.y + 180, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("dialog", { name: /What comes after/ }).getByRole("button", { name: /^Note/ }).click();
  await expect(boxes(page)).toHaveCount(8);
  await expect.poll(() => drawing(AT)).toContain("goal --> note");

  // By keyboard: Delete takes the box, Cmd+Z brings it back; arrows move between boxes; Enter edits.
  const note = box(page, /^Note: Note/);
  await note.focus();
  await page.keyboard.press("Delete");
  await expect(boxes(page)).toHaveCount(7);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(boxes(page)).toHaveCount(8);
  await box(page, /^Happens: /).focus();
  await page.keyboard.press("ArrowRight");
  await expect(box(page, /^Agent: Writer/)).toBeFocused();
  // Once to go up to it, once more to change it.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Agent's name" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Agent's name" })).toBeFocused();
  await page.keyboard.press("Escape");

  // Words changed in place.
  await page.getByRole("button", { name: "See all of it" }).click();
  await near(page, /^Note: Leave them alone/);
  const name = box(page, /^Note: Leave them alone/).getByRole("textbox", { name: "Name" });
  await name.fill("Let them be");
  await name.press("Enter");
  await expect.poll(() => drawing(AT)).toContain("note: Let them be");
});

test("the same flow as text, both ways, with the wrong line named", async ({ page }) => {
  await page.goto(URL);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "As text" }).click();
  const before = await text(page).inputValue();
  expect(before).toContain("flowchart LR");
  await text(page).fill(`${before}\n  extra["note: Typed in"]\n  note -> extra`);
  const wrong = before.split("\n").length + 2;
  await expect(page.getByText(`Line ${wrong}: use --> to join two boxes.`)).toBeVisible();
  await shot(page, "text-wrong");
  await text(page).fill(`${before}\n  extra["note: Typed in"]`);
  await expect(box(page, /^Note: Typed in/)).toBeVisible();
  await expect.poll(() => drawing(AT)).toContain("Typed in");
  await clean(page);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await box(page, /^Note: Typed in/).focus();
  await page.keyboard.press("Delete");
  await expect.poll(() => drawing(AT)).not.toContain("Typed in");
});

test("run in practice: it stops for a yes, then says what it came to", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(URL);
  await page.getByRole("button", { name: "Run it", exact: true }).click();
  const yes = page.getByRole("button", { name: /^Say yes to/ }).first();
  for (let i = 0; i < 2; i++) {
    await expect(yes).toBeVisible();
    await shot(page, `stops-${i}`);
    await yes.click();
  }
  await expect(page.getByRole("button", { name: "Run it again" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "12 made-up people" })).toBeVisible();
  await shot(page, "ran");
  await clean(page);
});

test("another client's redraw is taken in", async ({ page }) => {
  await page.goto(URL);
  await expect(box(page, /^Goal: /)).toBeVisible();
  const now = await drawing(AT);
  const [r] = await bot.say({ id: newId(), space: "strelva", is: "want", act: "draw", on: AT, input: { text: now.replace("Talk with them yourself", "Ring them") } });
  expect(r?.was).toBe("done");
  await expect(box(page, /^Your yes: Ring them/)).toBeVisible();
  await expect(page.getByText("Someone else redrew this.")).toBeVisible();
});

test("said in a sentence: a new one opens when it lands, and a change arrives live with undo", async ({ page }) => {
  await page.goto("/#/in/strelva?at=flow%2Fnew");
  const say = page.getByRole("textbox", { name: "What should happen" });
  await expect(say).toBeFocused();
  await say.fill("When someone cancels, find out why and draft a reply");
  await say.press("Enter");
  // No agent runs here, so it says so.
  await expect(page.getByRole("status").filter({ hasText: "No agent can start from here" })).toBeVisible();
  await shot(page, "said");
  await clean(page);
  const [made] = await bot.say({ id: newId(), space: "strelva", is: "want", act: "draw", input: { name: "Cancelled", text: 'flowchart LR\n  s(["signal: Someone cancels / cancel"])\n  w[["agent: Writer / find out why / as they come / asks first"]]\n  s --> w' } });
  expect(made?.was).toBe("done");
  await expect(page).toHaveURL(/flow%2Fcancelled/);
  await expect(boxes(page)).toHaveCount(2);

  const change = page.getByRole("textbox", { name: "Say what should change" });
  await change.fill("make the whole thing friendlier for people who were here for years");
  await change.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Not drawn yet" })).toBeVisible();
  const at = "strelva/flow/cancelled";
  const [r] = await bot.say({ id: newId(), space: "strelva", is: "want", act: "draw", on: at, input: { text: `${await drawing(at)}\n  n["note: Thank them"]\n  w --> n` } });
  expect(r?.was).toBe("done");
  await expect(boxes(page)).toHaveCount(3);
  await expect(page.getByText("Redrawn as you said.")).toBeVisible();
  await shot(page, "redrawn");
  await page.getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect(boxes(page)).toHaveCount(2);
  await expect.poll(() => drawing(at)).not.toContain("Thank them");
});

test("the same drawing put in another product, with nothing turned on", async ({ page }) => {
  await page.goto(URL);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Also use on…" }).click();
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Use it there too" }).click();
  await expect(page.getByText("It needs turning on.")).toBeVisible();
  await shot(page, "also");
  await clean(page);
  const there = "corner-shop/flow/someone-has-the-problem";
  await expect.poll(() => drawing(there)).toBe(await drawing(AT));
  expect((await bot.look({ at: there })).thing?.state?.id).toBe("drawing");
  // Asked again, it isn't piled up.
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Use it there too" }).click();
  await expect(page.getByText("already has it.")).toBeVisible();
});

const MINE = "strelva/flow/demo-asked";
test("turned on with a yes, something happens, and its words wait for one on their box", async ({ page }) => {
  const [r] = await bot.say({
    id: newId(), space: "strelva", is: "want", act: "draw",
    input: { id: "demo-asked", name: "Demo asked", text: 'flowchart LR\n  s(["signal: Someone asks for a demo / demo.example/asked"])\n  w[["agent: Writer / Write a first hello / as they come / asks first"]]\n  n["note: Done"]\n  s --> w\n  w --> n' },
  });
  expect(r?.was).toBe("done");
  await page.goto("/#/in/strelva?at=flow%2Fdemo-asked");
  await page.getByRole("button", { name: "Turn on", exact: true }).click();
  await expect(page.getByLabel("Most things in a day")).toHaveValue("10");
  await expect(page.getByLabel("Most it may spend, in dollars")).toHaveValue("5");
  await page.getByRole("button", { name: "Read what you're saying yes to" }).click();
  await expect(page.getByRole("group", { name: "What you're saying yes or no to" })).toContainText("Tract sends nothing");
  await shot(page, "yes");
  await clean(page);
  // Box by box is folded, and no yes is taken until it has been opened.
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.getByText("Read what each box does, then say yes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Turn off" })).toHaveCount(0);
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(page.getByRole("button", { name: "Turn off" })).toBeVisible();

  await bot.say({ id: newId(), space: "strelva", is: "saw", from: "demo.example", event: { sort: "demo.example/asked", says: "Can I see it on Friday?", who: "a shop owner" } });
  let wake: Thing | undefined;
  await expect.poll(async () => (wake = (await bot.look({ at: MINE, kind: "wake" })).groups[0]?.things[0]), { timeout: 20_000 }).toBeTruthy();
  const on = wake?.at ?? "";
  await bot.say({ id: newId(), space: "strelva", is: "want", act: "take", on });
  await expect(page.getByRole("button", { name: "1 being worked on" })).toBeVisible();
  await bot.say({ id: newId(), space: "strelva", is: "want", act: "hand-back", on, input: { says: "Wrote a short hello.", words: "Happy to show you on Friday. What time suits?" } });

  const waits = page.getByRole("button", { name: "1 waiting for your yes" });
  await expect(waits).toBeVisible({ timeout: 20_000 });
  await shot(page, "waiting");
  await waits.click();
  await expect(page.getByRole("group", { name: "What you're saying yes or no to" })).toContainText("Happy to show you on Friday");
  await shot(page, "answer");
  await page.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(waits).toHaveCount(0);

  // The words are theirs to post, and stay until they say whether they went out.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const post = page.getByRole("region", { name: "Yours to post" });
  await expect(post).toContainText("Happy to show you on Friday");
  await post.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(post).toContainText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Happy to show you on Friday. What time suits?");
  await shot(page, "post");
  await page.reload();
  await expect(post).toContainText("Happy to show you on Friday");
  await post.getByRole("button", { name: "Yes, posted" }).click();
  await expect(post).toHaveCount(0);

  // A redraw doesn't change what runs until it's turned on again.
  const name = box(page, /^Note: Done/).getByRole("textbox", { name: "Name" });
  await name.fill("All done");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: "Turn on the changes" })).toBeVisible();
  await shot(page, "on-changed");
  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByRole("button", { name: "Turn on", exact: true })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test("it fits, reads downwards, and two fingers zoom it", async ({ page }) => {
    await page.goto("/#/in/strelva?at=flow%2Fnew");
    await page.getByRole("button", { name: /^Someone replies/ }).click();
    await expect(boxes(page)).toHaveCount(9);
    const first = await box(page, /^Happens: /).boundingBox();
    const second = await box(page, /^If: /).first().boundingBox();
    expect(second?.y ?? 0).toBeGreaterThan((first?.y ?? 0) + (first?.height ?? 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const name of ["Turn on", "Run it", "More"]) {
      const b = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect(b, name).not.toBeNull();
      expect((b?.x ?? 0) + (b?.width ?? 0), name).toBeLessThanOrEqual(390);
    }
    await page.waitForTimeout(500);
    await shot(page, "phone");
    await clean(page);

    // The boxes are behind one button; the sentence stays.
    await expect(page.getByRole("toolbar", { name: "Add a box" })).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Say what should change" })).toBeVisible();
    await page.getByRole("button", { name: "Add a box" }).click();
    await expect(page.getByRole("toolbar", { name: "Add a box" })).toBeVisible();
    await shot(page, "phone-tray");
    await clean(page);
    await page.getByRole("button", { name: "Add a box" }).click();

    const wide = async () => (await box(page, /^If: /).first().boundingBox())?.width ?? 0;
    const was = await wide();
    const cdp = await page.context().newCDPSession(page);
    const fingers = (type: string, apart: number) => cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: type === "touchEnd" ? [] : [{ x: 195 - apart, y: 400, id: 1 }, { x: 195 + apart, y: 400, id: 2 }] });
    await fingers("touchStart", 40);
    for (let a = 50; a <= 90; a += 10) await fingers("touchMove", a);
    await fingers("touchEnd", 90);
    await expect.poll(wide).toBeGreaterThan(was * 1.3);

    await page.getByRole("button", { name: "Turn on", exact: true }).click();
    await shot(page, "phone-turn-on");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "As text" }).click();
    await shot(page, "phone-text");
  });
});
