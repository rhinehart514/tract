// Everything's first screen (docs/adr/0042): what needs a yes, cleared one after another with a thumb
// or a few keys, words copied and posted; what got done on its own; what happened that nobody is on.
// Everything here is filled in through the protocol, by another client, as a person's agents would.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { createGtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";
import type { Receipt, Statement } from "../src/protocol/types.ts";
import { connectStore } from "../src/shared/storehost.ts";
import { startRepo } from "../src/truth/start.ts";

const BASE = `http://127.0.0.1:${PORT}`;
type Loose = Statement extends infer T ? (T extends Statement ? Omit<T, "id" | "space"> : never) : never;
let request: APIRequestContext;
let bot: Client;
let you: Client;

const enrol = async (name: string): Promise<Client> => {
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name } })).json()) as { token: string };
  return createClient({ url: `${BASE}/tract/v0`, token, key: k.key.privateKey });
};
const say = async (space: string, s: Loose, c = bot): Promise<Receipt> => {
  const [r] = await c.say({ id: newId(), space, ...s } as Statement);
  if (!r || r.was === "refused") throw new Error(JSON.stringify(r));
  return r;
};
const yes = async (r: Receipt) => {
  if (r.was !== "waiting") throw new Error(JSON.stringify(r));
  expect((await you.answer({ space: r.at.split("/")[0] ?? "", at: r.at, digest: r.digest }, true)).was).toBe("done");
};
const things = async (at: string, kind: string) => (await bot.look({ ...(at ? { at } : {}), kind, limit: 200 })).groups[0]?.things ?? [];
const product = async (id: string) => {
  const dir = `${RUN_DIR}${id}`;
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/README.md`, "Ships boxes in a day.\n");
    execFileSync("git", ["init", "-q"], { cwd: dir });
    startRepo(dir, { draft: { name: id.charAt(0).toUpperCase() + id.slice(1), promise: "Boxes in a day.", buyer: "Shops", offer: "Boxes", audiences: [{ id: "shops", who: "Shops" }], claims: [{ id: "day", text: "Ships in a day", source: "README.md#in a day" }] } });
  }
  expect((await request.post("/api/register", { data: { dir } })).ok()).toBe(true);
};

const flow = (sort: string, how: "asks first" | "on its own", job: string) => `flowchart LR
  s(["signal: Someone signs up / ${sort}"])
  w[["agent: Welcomer / ${job} / as they come / ${how}"]]
  n["note: That's all"]
  s --> w
  w --> n`;
const turnOn = async (space: string, name: string, text: string) => {
  await say(space, { is: "want", act: "draw", on: space, input: { name, text } });
  const at = `${space}/flow/${name.toLowerCase().replace(/ /g, "-")}`;
  await yes(await say(space, { is: "want", act: "turn-on", on: at, input: { text, a_day: 50, spend: 20, until: addDays(localDay(), 30) } }));
};
const happens = (space: string, sort: string, says: string, who?: string) => say(space, { is: "saw", from: "the shop", event: { sort, says, key: newId(), url: "https://example.com/thread", ...(who ? { who } : {}) } });
// Another agent takes every open piece of work and hands it back with words.
const work = async (space: string, n: number, words: (i: number) => string) => {
  await expect.poll(async () => (await things(space, "wake")).filter((w) => w.state?.id === "open").length, { timeout: 20_000 }).toBe(n);
  const open = (await things(space, "wake")).filter((w) => w.state?.id === "open").reverse();
  for (const [i, w] of open.entries()) {
    await say(space, { is: "want", act: "take", on: w.at });
    await say(space, { is: "want", act: "hand-back", on: w.at, input: { says: "Wrote a first hello.", words: words(i), url: "https://example.com/thread" } });
  }
};
const hello = (who: string) => `Hi ${who}, thanks for joining. What made you look for this?`;
const NAMES = ["Dana", "Priya", "Marcus", "Lee", "Sam", "Noor"];
const LONG = `Write up what every shop said this month and what to change first.\n\n${Array.from({ length: 24 }, (_, i) => `${i + 1}. Look at what shop ${i + 1} asked for and whether the box fits it.`).join("\n")}`;

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ playwright }) => {
  request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  await product("acme");
  // An agent's key, not a person's: what it does is done without them, and it can't say yes.
  const gtm = await createGtm(await connectStore(`${RUN_DIR}tract.pg`, { sqlite: `${RUN_DIR}tract.db` }), () => Promise.resolve([]));
  const { token } = await gtm.statements.addKey({ name: "Helper bot", is: "agent" });
  await gtm.close();
  bot = createClient({ url: `${BASE}/tract/v0`, token });
  you = await enrol("Someone");
  // `cofork open` also adds the repo it's run from: not one of these.
  await request.delete("/api/products/tract");
});

const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const waiting = (page: Page) => page.getByRole("region", { name: /^Waiting on you/ });
const rows = (page: Page) => waiting(page).getByRole("listitem");
const shot = (page: Page, name: string) => page.screenshot({ path: `${RUN_DIR}home-${name}.png` });
const clean = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ").slice(0, 300)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

test("a product with nothing set to happen leads to the sentence box", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Say what should happen" })).toBeVisible();
  await shot(page, "first");
  await page.getByRole("button", { name: "Say what should happen" }).click();
  await expect(page.getByRole("textbox", { name: "What should happen" })).toBeFocused();
});

test("what needs a yes leads, costliest first, and is filled by other clients", async ({ page }) => {
  for (const id of ["corner", "kiln"]) await product(id);
  // What a new product asks on its own is answered first, so what's counted below is only what's made here.
  for (const t of (await things("", "waiting")).filter((x) => x.waits)) await yes({ id: "", was: "waiting", at: t.at, ...(t.waits as NonNullable<typeof t.waits>) });
  await turnOn("acme", "Welcome", flow("joined", "asks first", "write a first hello"));
  await turnOn("corner", "Welcome", flow("joined", "asks first", "write a first hello"));
  await turnOn("kiln", "Tidy up", flow("waitlist", "on its own", "note who joined"));
  for (const [i, who] of NAMES.entries()) await happens(i < 3 ? "acme" : "corner", "joined", `${who} signed up`, who);
  await work("acme", 3, (i) => hello(NAMES[i] ?? ""));
  await work("corner", 3, (i) => hello(NAMES[i + 3] ?? ""));
  await happens("kiln", "waitlist", "Ada joined the list", "Ada");
  await work("kiln", 1, () => "Noted.");
  await say("acme", { is: "did", says: "Answered a question on the landlord forum", day: localDay() });
  await say("kiln", { is: "want", act: "work", on: "kiln", input: { ask: "Find out why the quote page lost people" } });
  await say("acme", { is: "want", act: "work", on: "acme", input: { ask: LONG } });
  await happens("kiln", "cancelled", "Cancelled the Pro plan: too dear for one van", "Ray");
  await happens("kiln", "cancelled", "Cancelled: moved to a spreadsheet", "Jo");
  await happens("corner", "complaint", "The box arrived crushed", "Mo");

  await expect.poll(async () => (await things("", "waiting")).filter((t) => t.waits).length, { timeout: 20_000 }).toBe(8);
  await page.goto("/");
  await expect(h1(page)).toContainText("8 need your yes.");
  await expect(rows(page)).toHaveCount(8);
  // Words for somebody are on screen whole, with Yes and No in the row.
  await expect(rows(page).first().getByText(hello("Dana"))).toBeVisible();
  await expect(rows(page).first().getByRole("button", { name: "Yes" })).toBeVisible();
  // The rest of what a yes covers is a tap away, in the row, before the yes.
  await rows(page).first().getByText("Details").click();
  await expect(rows(page).first()).toContainText("Cofork sends nothing.");
  await expect(rows(page).first()).toContainText("Wrote a first hello.");
  await expect(rows(page).first().getByRole("link", { name: "example.com" })).toHaveAttribute("href", /example\.com\/thread/);
  await rows(page).first().getByText("Details").click();
  // One solid button, on the row that's next.
  await expect(waiting(page).locator("[data-answer=yes].bg-primary")).toHaveCount(1);
  await expect(page.getByRole("region", { name: /^Done without you/ })).toContainText("Answered a question on the landlord forum");
  const happened = page.getByRole("region", { name: /^Happened/ });
  await expect(happened).toContainText("And 1 more like it.");
  await expect(happened.getByRole("button", { name: "Draw what happens next" })).toHaveCount(1);
  await expect(happened.getByRole("button", { name: "Have an agent on it" })).toHaveCount(1);
  await expect(page.getByRole("list", { name: /^Products/ }).getByRole("listitem")).toHaveCount(3);
  await shot(page, "desktop");
  await clean(page);
});

test("a long plan is opened before there's a yes to press", async ({ page }) => {
  await page.goto("/");
  const row = rows(page).filter({ hasText: "Write up what every shop said" });
  await expect(row.getByRole("button", { name: "Yes" })).toHaveCount(0);
  await row.focus();
  await page.keyboard.press("y");
  await expect(row.getByText("24. Look at what shop 24 asked for")).toBeVisible();
  await expect(row.getByRole("group", { name: /What you're saying yes or no to/ })).toBeFocused();
  // Opening it answered nothing.
  expect((await things("", "waiting")).filter((t) => t.waits)).toHaveLength(8);
});

test("by thumb on a phone: yes, copy and open, posted or not, and what came back", async ({ browser }) => {
  test.slow();
  const ctx = await browser.newContext({ baseURL: BASE, ...phone, permissions: ["clipboard-read", "clipboard-write"] });
  await ctx.route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>there</p>" }));
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(rows(page)).toHaveCount(8);
  await shot(page, "phone");
  await clean(page);
  for (const who of ["Dana", "Priya", "Marcus"]) {
    const row = page.locator(`li[data-at="${(await rows(page).filter({ hasText: `for ${who}` }).getAttribute("data-at")) ?? ""}"]`);
    const press = row.getByRole("button", { name: "Yes" });
    expect((await press.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    await press.tap();
    const post = row.getByRole("region", { name: "Yours to post" });
    await expect(post).toContainText(hello(who));
    if (who === "Dana") await shot(page, "phone-post");
    const popup = ctx.waitForEvent("page");
    await post.getByRole("button", { name: "Copy and open" }).tap();
    await (await popup).close();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(hello(who));
    // Then whether it went out. Dana's is left for after the reload.
    if (who === "Dana") continue;
    await post.getByRole("button", { name: "Yes, posted" }).tap();
    await expect(row).toContainText("Posted.");
    await expect(row.getByRole("button", { name: "They replied" })).toBeVisible();
  }
  await shot(page, "phone-posted");
  const lee = page.locator(`li[data-at="${(await rows(page).filter({ hasText: "for Lee" }).getAttribute("data-at")) ?? ""}"]`);
  await lee.getByRole("button", { name: "No", exact: true }).tap();
  await expect(lee).toContainText("You said no.");
  // Answered ones stay where they were, and nothing moved up past them.
  await expect(rows(page)).toHaveCount(8);
  // The solid button moves to the next row with a fade: measured once it has.
  await page.waitForTimeout(300);
  await shot(page, "phone-cleared");
  await clean(page);
  // After a reload, what's still to post is here first, and who was written to is a tap from heard.
  await page.reload();
  const dana = waiting(page).getByRole("listitem").filter({ hasText: "for Dana" });
  await expect(dana.getByRole("region", { name: "Yours to post" })).toContainText(hello("Dana"));
  await dana.getByRole("button", { name: "Yes, posted" }).tap();
  const sent = page.getByRole("region", { name: /^Waiting to hear/ });
  const priya = sent.getByRole("listitem").filter({ hasText: "Priya" });
  await priya.getByRole("button", { name: "They paid" }).tap();
  await priya.getByRole("textbox").fill("22");
  await priya.getByRole("button", { name: "Save" }).tap();
  await expect(priya).toHaveCount(0);
  await sent.getByRole("listitem").filter({ hasText: "Marcus" }).getByRole("button", { name: "They replied" }).tap();
  await expect(sent.getByRole("listitem").filter({ hasText: "Marcus" })).toHaveCount(0);
  await ctx.close();
});

test("by keyboard: j and k move, y and n answer, Enter never does", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.context().route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>there</p>" }));
  await page.goto("/");
  await expect(rows(page).first()).toBeVisible();
  await page.keyboard.press("j");
  await expect(rows(page).nth(0)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press("k");
  await expect(rows(page).nth(0)).toBeFocused();
  const before = (await things("", "waiting")).filter((t) => t.waits).length;
  await page.keyboard.press("Enter");
  await expect(rows(page).nth(0).getByRole("button", { name: "Yes" })).toBeFocused();
  expect((await things("", "waiting")).filter((t) => t.waits)).toHaveLength(before);
  await page.keyboard.press("y");
  await expect(rows(page).nth(0).getByRole("region", { name: "Yours to post" }).getByRole("button", { name: "Copy and open" })).toBeFocused();
  await rows(page).nth(0).getByRole("button", { name: "Copy and open" }).click();
  await page.bringToFront();
  await rows(page).nth(0).getByRole("button", { name: "Didn't" }).click();
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press("n");
  await expect(rows(page).nth(1)).toContainText("You said no.");
  await expect(rows(page).nth(2)).toBeFocused();
});

test("one that changed is read again before anyone can agree to it", async ({ page }) => {
  const pack = (then: string) => ({ judge: false, pack: { id: "ads.example", version: "1", name: "Ads", says: "Runs ads.", acts: [{ id: "ads.example/run", label: "Run the ad", input: { type: "object", properties: {}, additionalProperties: false }, then, undo: null }] } });
  await yes(await bot.say({ id: newId(), space: "~", is: "want", act: "pack", input: pack("It runs for a day.") }).then(([r]) => r as Receipt));
  await say("acme", { is: "want", act: "ads.example/run", on: "acme", input: {} });
  await page.goto("/");
  const row = rows(page).filter({ hasText: "Run the ad" });
  await expect(row.getByText(/It runs for a day/)).toBeVisible();
  await yes(await bot.say({ id: newId(), space: "~", is: "want", act: "pack", input: pack("It runs for a whole week.") }).then(([r]) => r as Receipt));
  await expect(row.getByText(/This has changed since you opened it/)).toBeVisible();
  await row.getByRole("button", { name: "Yes" }).click();
  await expect(row.getByText(/It changed while you were reading/)).toBeVisible();
  await expect(row.getByText(/It runs for a whole week/)).toBeVisible();
  await row.getByRole("button", { name: "No", exact: true }).click();
  await expect(row).toContainText("You said no.");
});

test("what happened is one press from an agent or a drawing", async ({ page }) => {
  await page.goto("/");
  const happened = page.getByRole("region", { name: /^Happened/ });
  await happened.getByRole("button", { name: "Draw what happens next" }).click();
  const form = page.getByRole("form", { name: "Draw what happens next" });
  await expect(form.getByRole("textbox")).toHaveValue("When something like this happens (cancelled), draft what I'd say for me to check");
  await page.keyboard.press("Escape");
  await happened.getByRole("button", { name: "Have an agent on it" }).click();
  await page.getByRole("form", { name: "Have an agent on it" }).getByRole("button", { name: "Have an agent on it" }).click();
  await expect(happened.getByText("The box arrived crushed")).toHaveCount(0);
});

test("with nothing left, it says so and what's running", async ({ page }) => {
  for (const t of (await things("", "waiting")).filter((x) => x.waits)) {
    expect((await you.answer({ space: t.at.split("/")[0] ?? "", at: t.at, digest: t.waits?.digest ?? "" }, false)).was).toBe("done");
  }
  await page.goto("/");
  await expect(h1(page)).toContainText("Nothing needs you.");
  await expect(page.getByRole("main").getByText(/“Welcome” in .* is on until/).first()).toBeVisible();
  await expect(waiting(page)).toHaveCount(0);
  await shot(page, "empty");
  await clean(page);
});
