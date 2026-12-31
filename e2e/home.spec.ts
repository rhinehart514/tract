// What's going on across every business, in Activity (docs/specs/business-lab.md): what needs a yes,
// cleared one after another with a thumb or a few keys, words copied and posted; what got done on its
// own; what happened that nobody is on.
// Everything here is filled in through the protocol, by another client, as a person's agents would.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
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
  // `tract open` also adds the repo it's run from: not one of these.
  await request.delete("/api/products/tract");
});

const activity = (page: Page) => page.getByRole("dialog", { name: "Activity" });
const waiting = (page: Page) => page.getByRole("region", { name: "Waiting on you" });
const rows = (page: Page) => waiting(page).locator("li[data-row]");
const rowOf = async (page: Page, words: string) => page.locator(`li[data-row="${(await rows(page).filter({ hasText: words }).getAttribute("data-row")) ?? ""}"]`);
const open = async (row: Locator) => {
  await row.locator("> button").click();
  return row;
};
const yours = (page: Page) => page.getByRole("region", { name: "Yours to post" });
const shot = (page: Page, name: string) => page.screenshot({ path: `${RUN_DIR}home-${name}.png` });
const clean = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" ").slice(0, 300)}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

test("a product with nothing set to happen leads to the sentence box", async ({ page }) => {
  await page.goto("/#/waiting");
  await expect(activity(page)).toContainText("Nothing happens by itself yet.");
  const go = activity(page).getByRole("link", { name: "Say what should happen" });
  await expect(go).toBeVisible();
  await shot(page, "first");
  await go.click();
  await expect(page.getByRole("textbox", { name: "What should happen" })).toBeVisible();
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
  await page.goto("/#/waiting");
  await expect(rows(page)).toHaveCount(8);
  // No yes is on screen until its row is opened, and then the words are whole.
  await expect(waiting(page).getByRole("button", { name: "Yes", exact: true })).toHaveCount(0);
  const dana = await open(await rowOf(page, "Dana"));
  await expect(dana.getByText(hello("Dana"))).toBeVisible();
  await expect(dana.getByRole("button", { name: "Yes", exact: true })).toBeVisible();
  await dana.getByText("Details").click();
  await expect(dana).toContainText("Tract sends nothing.");
  await expect(dana).toContainText("Wrote a first hello.");
  await expect(dana.getByRole("link", { name: "example.com" })).toHaveAttribute("href", /example\.com\/thread/);
  // At most one solid button is on screen.
  expect(await activity(page).locator("button.bg-primary").count()).toBeLessThanOrEqual(1);
  await expect(activity(page).getByRole("region", { name: "Done without you" })).toContainText("Answered a question on the landlord forum");
  const happened = activity(page).getByRole("region", { name: "Happened" });
  await expect(happened).toContainText("And 1 more like it.");
  await expect(happened.getByRole("button", { name: "Draw what happens next" })).toHaveCount(1);
  await expect(happened.getByRole("button", { name: "Have an agent on it" })).toHaveCount(1);
  await expect(activity(page).getByRole("region", { name: "On by itself" })).toContainText(/“Welcome” in .* is on until/);
  await shot(page, "desktop");
  await clean(page);
  await page.goto("/");
  for (const name of ["Acme", "Corner", "Kiln"]) await expect(page.getByRole("main").getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
});

test("a long plan is opened before there's a yes to press", async ({ page }) => {
  await page.goto("/#/waiting");
  const row = await rowOf(page, "Write up what every shop said");
  await expect(row.getByRole("button", { name: "Yes", exact: true })).toHaveCount(0);
  await row.focus();
  await page.keyboard.press("y");
  await expect(row.getByText("24. Look at what shop 24 asked for")).toBeVisible();
  await expect(row.getByRole("group", { name: /What you're saying yes or no to/ })).toBeVisible();
  // Opening it answered nothing.
  expect((await things("", "waiting")).filter((t) => t.waits)).toHaveLength(8);
});

test("by thumb on a phone: yes, copy and open, posted or not, and what came back", async ({ browser }) => {
  test.slow();
  const ctx = await browser.newContext({ baseURL: BASE, ...phone, permissions: ["clipboard-read", "clipboard-write"] });
  await ctx.route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>there</p>" }));
  const page = await ctx.newPage();
  await page.goto("/#/waiting");
  await expect(rows(page)).toHaveCount(8);
  await shot(page, "phone");
  await clean(page);
  // What's to post, by who it's for.
  const post = (who: string) => yours(page).locator("[data-at]").filter({ hasText: `for ${who}` });
  for (const who of ["Dana", "Priya", "Marcus"]) {
    const row = await open(await rowOf(page, who));
    const press = row.getByRole("button", { name: "Yes", exact: true });
    expect((await press.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
    await press.tap();
    await expect(post(who)).toContainText(hello(who));
    if (who === "Dana") await shot(page, "phone-post");
    const popup = ctx.waitForEvent("page");
    await post(who).getByRole("button", { name: "Copy and open" }).tap();
    await (await popup).close();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(hello(who));
    // Then whether it went out. Dana's is left for after the reload.
    if (who === "Dana") continue;
    await post(who).getByRole("button", { name: "Yes, posted" }).tap();
    await expect(post(who)).toHaveCount(0);
  }
  await shot(page, "phone-posted");
  const lee = await open(await rowOf(page, "Lee"));
  await lee.getByRole("button", { name: "No", exact: true }).tap();
  await expect(activity(page)).toContainText("You said no.");
  await clean(page);
  // After a reload, what's still to post is here, and who was written to is a tap from heard.
  await page.reload();
  await expect(post("Dana")).toContainText(hello("Dana"));
  await post("Dana").getByRole("button", { name: "Yes, posted" }).tap();
  const sent = activity(page).getByRole("region", { name: "Waiting to hear" });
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
  await page.goto("/#/waiting");
  await expect(rows(page).first()).toBeVisible();
  await page.keyboard.press("j");
  await expect(rows(page).nth(0)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press("k");
  await expect(rows(page).nth(0)).toBeFocused();
  const before = (await things("", "waiting")).filter((t) => t.waits).length;
  const first = (await rows(page).nth(0).getAttribute("data-row")) ?? "";
  await page.keyboard.press("Enter");
  await expect(rows(page).nth(0).getByRole("button", { name: "Yes", exact: true })).toBeVisible();
  expect((await things("", "waiting")).filter((t) => t.waits)).toHaveLength(before);
  await page.keyboard.press("y");
  await expect.poll(async () => (await bot.look({ at: first })).thing?.waits).toBeUndefined();
  // The words that became theirs to post are dealt with: they didn't go out.
  await yours(page).getByRole("button", { name: "Copy and open" }).click();
  await page.bringToFront();
  await yours(page).getByRole("button", { name: "Didn't" }).click();
  await expect(yours(page)).toHaveCount(0);
  await expect(rows(page).first()).toBeVisible();
  await rows(page).nth(1).focus();
  const second = (await rows(page).nth(1).getAttribute("data-row")) ?? "";
  // The first n on a closed row only opens it.
  await page.keyboard.press("n");
  await expect(page.locator(`li[data-row="${second}"]`).getByRole("button", { name: "No", exact: true })).toBeVisible();
  expect((await bot.look({ at: second })).thing?.waits).toBeDefined();
  await page.keyboard.press("n");
  await expect.poll(async () => (await bot.look({ at: second })).thing?.waits).toBeUndefined();
});

test("one that changed is read again before anyone can agree to it", async ({ page }) => {
  const pack = (then: string) => ({ judge: false, pack: { id: "ads.example", version: "1", name: "Ads", says: "Runs ads.", acts: [{ id: "ads.example/run", label: "Run the ad", input: { type: "object", properties: {}, additionalProperties: false }, then, undo: null }] } });
  await yes(await bot.say({ id: newId(), space: "~", is: "want", act: "pack", input: pack("It runs for a day.") }).then(([r]) => r as Receipt));
  await say("acme", { is: "want", act: "ads.example/run", on: "acme", input: {} });
  await page.goto("/#/waiting");
  const row = await open(await rowOf(page, "Run the ad"));
  await expect(row.getByText(/It runs for a day/)).toBeVisible();
  await yes(await bot.say({ id: newId(), space: "~", is: "want", act: "pack", input: pack("It runs for a whole week.") }).then(([r]) => r as Receipt));
  await expect(row.getByText(/It runs for a whole week/)).toHaveCount(0);
  await row.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(row.getByText(/It changed while you were reading/)).toBeVisible();
  await expect(row.getByText(/It runs for a whole week/)).toBeVisible();
  await row.getByRole("button", { name: "No", exact: true }).click();
  await expect(activity(page).getByText(/You said no/).first()).toBeVisible();
});

test("what happened is one press from an agent or a drawing", async ({ page }) => {
  await page.goto("/#/waiting");
  const happened = activity(page).getByRole("region", { name: "Happened" });
  await happened.getByRole("button", { name: "Draw what happens next" }).click();
  const form = page.getByRole("form", { name: "Draw what happens next" });
  await expect(form.getByRole("textbox").first()).toHaveValue("When something like this happens (cancelled), draft what I'd say for me to check");
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await happened.getByRole("button", { name: "Have an agent on it" }).click();
  await page.getByRole("form", { name: "Have an agent on it" }).getByRole("button", { name: "Have an agent on it" }).click();
  await expect(happened.getByText("The box arrived crushed")).toHaveCount(0);
});

test("with nothing left, it says so and what's running", async ({ page }) => {
  for (const t of (await things("", "waiting")).filter((x) => x.waits)) {
    expect((await you.answer({ space: t.at.split("/")[0] ?? "", at: t.at, digest: t.waits?.digest ?? "" }, false)).was).toBe("done");
  }
  await page.goto("/#/waiting");
  await expect(activity(page)).toContainText("Nothing needs you.");
  await expect(activity(page).getByRole("region", { name: "On by itself" }).getByText(/“Welcome” in .* is on until/).first()).toBeVisible();
  await expect(waiting(page)).toHaveCount(0);
  await shot(page, "empty");
  await clean(page);
});
