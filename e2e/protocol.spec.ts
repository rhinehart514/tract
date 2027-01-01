// The app is a client of the protocol like any other: nothing it shows comes from anywhere else, an
// answer needs no mouse, a changed plan is read again, another client's words land while you look, and
// a kind nobody here has heard of is drawn like the rest.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { PORT, RUN_DIR } from "../playwright.config.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";
import type { Look, Receipt, Seen, Statement, Thing } from "../src/protocol/types.ts";
import { startRepo } from "../src/truth/start.ts";

const BASE = `http://127.0.0.1:${PORT}`;
type Loose = Statement extends infer T ? (T extends Statement ? Omit<T, "id" | "space"> & { space?: string } : never) : never;
interface Other {
  c: Client;
  say(s: Loose): Promise<Receipt>;
  yes(r: Receipt): Promise<void>;
}
// Someone else's client, written against the protocol alone.
const other = async (request: APIRequestContext, name: string): Promise<Other> => {
  const k = await makeKey();
  const { token } = (await (await request.post("/api/key", { data: { public: k.public, name } })).json()) as { token: string };
  const c = createClient({ url: `${BASE}/tract/v0`, token, key: k.key.privateKey });
  return {
    c,
    async say(s) {
      const [r] = await c.say({ id: newId(), space: "strelva", ...s });
      if (!r) throw new Error("no receipt");
      return r;
    },
    async yes(r) {
      if (r.was !== "waiting") throw new Error(JSON.stringify(r));
      expect((await c.answer({ space: r.at.split("/")[0] ?? "", at: r.at, digest: r.digest }, true)).was).toBe("done");
    },
  };
};
const pack = (then: string) => ({
  judge: false,
  pack: {
    id: "citewatch.example",
    version: "1",
    name: "Citewatch",
    says: "Counts how often AI answers name the product.",
    metrics: [{ id: "citewatch.example/citations", one: "citation", many: "citations", good: "up", adds: "sum" }],
    acts: [{ id: "citewatch.example/recheck", label: "Ask the questions again", input: { type: "object", properties: { questions: { type: "integer", minimum: 1, description: "How many to ask" }, engine: { type: "string", enum: ["all", "one"] }, weekly: { type: "boolean" } }, required: ["questions"], additionalProperties: false }, then, undo: null }],
  },
});
const page$ = (path: string) => `strelva/page/${encodeURIComponent(path)}`;

let bot: Other;
let you: Other;
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-tract-key": process.env.E2E_LAUNCH_KEY ?? "" } });
  expect((await request.post("/api/register", { data: { dir: `${RUN_DIR}strelva` } })).ok()).toBe(true);
  [bot, you] = await Promise.all([other(request, "Citewatch"), other(request, "Someone")]);
  const dir = `${RUN_DIR}acme`;
  // Playwright starts a new worker after a failure: what's there already stays as it was.
  if (existsSync(dir)) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/README.md`, "Acme ships boxes in a day.\n");
  execFileSync("git", ["init", "-q"], { cwd: dir });
  startRepo(dir, { draft: { name: "Acme", promise: "Boxes in a day.", buyer: "Shops", offer: "Boxes", audiences: [{ id: "shops", who: "Shops" }], claims: [{ id: "day", text: "Acme ships in a day", source: "README.md#in a day" }] } });
  expect((await request.post("/api/register", { data: { dir } })).ok()).toBe(true);
  await you.yes(await bot.say({ space: "~", is: "want", act: "pack", input: pack("It asks them today.") }));
  const at = (n: number) => addDays(localDay(), -n);
  await bot.say({ is: "saw", from: "asked 40 questions", numbers: Array.from({ length: 40 }, (_, i) => ({ metric: "citewatch.example/citations", day: at(i + 2), value: 20 + (i % 4) })).filter((_, i) => i !== 9) });
  await bot.say({ is: "did", says: "Put the prices back in the page's own words", day: at(6), about: [page$("/prices")] });
});

const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const main = (page: Page) => page.getByRole("main");
const waiting = (page: Page) => page.getByRole("region", { name: "Waiting on you" });
const rowFor = (page: Page, words: string) => waiting(page).locator("li[data-row]").filter({ hasText: words }).first();
const openRow = async (row: Locator) => {
  await row.locator("> button").click();
  return row;
};
const record = (page: Page) => page.getByRole("region", { name: "On record" });
// One kind of what's on record, opened.
const kindOn = async (page: Page, name: RegExp) => {
  await record(page).getByRole("button", { name }).click();
  return record(page).getByRole("list", { name });
};
const box = (page: Page) => page.getByRole("textbox", { name: "Say what you're after" });
const portfolioRow = (page: Page, name: string) => main(page).getByRole("link", { name, exact: true });
// The words are in, and what handing them over does is under them.
const typed = async (page: Page, words: string) => {
  await box(page).fill(words);
  await expect(page.getByRole("region", { name: "Ask or do" })).toContainText("To undo:");
};
const asksWith = async (space: string, text: string) => (await bot.c.look({ at: space, kind: "said", text })).groups[0]?.total ?? 0;

test("everything the app shows comes through the protocol", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith("/api/")) asked.push(p);
  });
  await page.goto("/#/?at=env%2Fstand");
  await portfolioRow(page, "Strelva").click();
  await expect(h1(page)).toContainText("Strelva");
  await page.goto("/#/in/strelva?at=env%2Fstand");
  await (await kindOn(page, /What was done/)).getByRole("link").first().click();
  await expect(h1(page)).toContainText("Put the prices back");
  // The shell's own: its live stream, which build this is, and the repos a business could start from.
  expect([...new Set(asked)].filter((p) => !["/api/state", "/api/events", "/api/build"].includes(p))).toEqual(["/api/key"]);
  // It enrols once: the next visit already has its key.
  asked.length = 0;
  await page.reload();
  await expect(h1(page)).toContainText("Put the prices back");
  expect(asked).not.toContain("/api/key");
});

test("a key that was ended is replaced without a word", async ({ page }) => {
  await page.goto("/#/?at=env%2Fstand");
  await expect(portfolioRow(page, "Acme")).toBeVisible();
  let refused = 0;
  await page.route("**/tract/v0/look", (r) => (refused++ ? r.fallback() : r.fulfill({ status: 401, json: { code: "no_key", says: "This key has been ended." } })));
  const again = page.waitForRequest("**/api/key");
  await portfolioRow(page, "Acme").click();
  await again;
  await expect(h1(page)).toContainText("Acme");
  await expect(page.getByText("This key has been ended")).toHaveCount(0);
});

test("a yes is given from what waits with nothing but a keyboard", async ({ page }) => {
  const r = await bot.say({ is: "want", act: "work", on: page$("/prices"), why: "It carried most of what was lost.", input: { ask: "Find out what the prices page used to say" } });
  await page.goto("/#/waiting");
  const row = rowFor(page, "Find out what the prices page used to say");
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: "Yes", exact: true })).toHaveCount(0);
  await row.focus();
  await page.keyboard.press("Enter");
  // The whole of what a yes covers, and how to take it back, is in the row before there's a yes to press.
  await expect(row.getByText("Why: It carried most of what was lost.")).toBeVisible();
  await expect(row.getByText("To undo: Stop it any time.")).toBeVisible();
  const yes = row.getByRole("button", { name: "Yes", exact: true });
  for (let n = 0; n < 60 && !(await yes.evaluate((el) => el === document.activeElement)); n++) await page.keyboard.press("Tab");
  await expect(yes).toBeFocused();
  await page.keyboard.press("Enter");
  // What came of it is where the question was, with how to take it back.
  await expect(waiting(page).getByText(/^You said yes\. Saved as.*To undo: Stop it any time/)).toBeVisible();
  if (r.was !== "waiting") throw new Error("not waiting");
  expect((await bot.c.look({ at: r.at })).thing?.state?.id).toBe("done");
});

test("a plan that changed is read again before anyone can agree to it", async ({ page }) => {
  await bot.say({ is: "want", act: "citewatch.example/recheck", input: { questions: 41 } });
  await page.goto("/#/waiting");
  const row = await openRow(rowFor(page, "Ask the questions again"));
  await expect(row.getByText(/It asks them today\./)).toBeVisible();
  // The pack now says its act does something else.
  await you.yes(await bot.say({ space: "~", is: "want", act: "pack", input: pack("It asks them today, and every day after.") }));
  await expect(row.getByText(/It asks them today\.\n/)).toBeVisible();
  await row.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(row.getByText(/and every day after/)).toBeVisible();
  await expect(row.getByText(/It changed while you were reading/)).toBeVisible();
  await expect(row.getByRole("group", { name: /What you're saying yes or no to/ })).toBeFocused();
  await row.getByRole("button", { name: "No", exact: true }).click();
  await expect(waiting(page).getByText("You said no. Said no. Nothing was done.")).toBeVisible();
});

test("what another client says shows while you're looking, and nothing you hold is lost", async ({ page }) => {
  await page.goto("/#/in/strelva?at=env%2Fstand");
  await expect(h1(page)).toContainText("Strelva");
  const done = await kindOn(page, /What was done/);
  await box(page).fill("half a thought about something quite long that is still being written");
  await bot.say({ is: "did", says: "Answered a question on the forum", day: localDay(), about: [page$("/")] });
  await expect(done.getByRole("link", { name: "Answered a question on the forum" })).toBeVisible({ timeout: 8000 });
  await expect(box(page)).toHaveValue(/^half a thought/);
  await expect(box(page)).toBeFocused();
});

test("when the door stops answering it says so on the screen and the tab, and when it's back", async ({ page }) => {
  await page.goto("/#/in/strelva?at=env%2Fstand");
  await expect(h1(page)).toContainText("Strelva");
  await page.route("**/tract/v0/look", (r) => r.abort());
  // The request already open ends when something changes; every one after it fails.
  await bot.say({ is: "think", says: "The price is hard to find.", about: "strelva" });
  await expect(page.getByRole("status").filter({ hasText: "Not up to date. Tract stopped answering." })).toHaveCount(1, { timeout: 15_000 });
  await expect(page).toHaveTitle(/^Not up to date/);
  await page.unroute("**/tract/v0/look");
  await page.getByRole("button", { name: "Try now" }).click();
  await expect(page.getByText(/Not up to date\. Tract/)).toHaveCount(0);
  await expect(page).not.toHaveTitle(/Not up to date/);
});

// A kind Tract has never had, answered the way its server answers any kind: among others it comes
// without its lines, acts and more; asked for by kind, or on its own, it's whole.
const tasting = async (page: Page, space: string, ago = 0): Promise<void> => {
  const day = (n: number) => addDays(localDay(), n - ago);
  const little: Thing = {
    at: `${space}/tasting/t%2F1`, kind: "tasting", name: "The Tuesday tasting", says: "Eleven came, and four asked the price.", day: day(0), version: "v1",
    state: { id: "lively", label: "Lively", tone: "good" }, values: [{ id: "came", label: "Came", value: 11, unit: "people" }], links: [{ as: "held at", to: "acme", name: "Acme" }],
  };
  const thing: Thing = {
    ...little, more: ["Two asked about shipping."],
    series: [{ metric: "door/people", label: "People at the door", unit: "people", from: { name: "Doorbell", is: "source" }, good: "up", judged: false, through: day(-2), days: Array.from({ length: 30 }, (_, i) => [day(i - 31), i === 12 ? null : 5 + (i % 3)]), breaks: [] }],
    can: [{ act: "door.example/again", label: "Hold another", input: { type: "object", properties: { when: { type: "string", title: "Which evening" }, seats: { type: "integer" } }, required: ["when", "seats"] }, needs: "yes", then: "The door opens again.", undo: null }],
  };
  await page.route("**/tract/v0/look", async (r) => {
    const q = r.request().postDataJSON() as Look;
    if (q.at === thing.at) return q.unless ? new Promise(() => undefined) : r.fulfill({ json: { protocol: "tract/0", thing, path: [{ as: "in", to: "", name: "Everything" }, { as: "in", to: space, name: space }], groups: [], version: "s1" } satisfies Seen });
    if (q.at !== space || (q.kind && q.kind !== "tasting")) return r.fallback();
    const s = (await (await r.fetch({ postData: JSON.stringify({ at: space }) })).json()) as Seen;
    return r.fulfill({ json: { ...s, groups: [{ kind: "tasting", label: "Tastings", total: 1, things: [q.kind ? thing : little], more: null }, ...(q.kind ? [] : s.groups)] } satisfies Seen });
  });
};

test("a kind nobody here has heard of is listed, opened, gone into and asked of like any other", async ({ page }) => {
  await tasting(page, "strelva");
  await page.goto("/#/in/strelva?at=env%2Fstand");
  const row = (await kindOn(page, /Tastings/)).getByRole("listitem");
  await expect(row).toContainText("Lively");
  await expect(row).toContainText("Eleven came, and four asked the price.");
  await row.getByRole("link", { name: "The Tuesday tasting" }).click();
  await expect(h1(page)).toContainText("The Tuesday tasting");
  await expect(main(page).getByRole("img", { name: /People at the door.*1 day wasn't read.*never used to say/i }).or(main(page).getByRole("slider", { name: /People at the door/ })).first()).toBeVisible();
  await expect(main(page).getByText("Two asked about shipping.")).toBeVisible();
  await expect(main(page).getByText("11 people")).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Acme" })).toBeVisible();
  await expect(page.getByText("Filed by Doorbell. Never used to say whether a change worked.")).toBeVisible();
  // Its act has a form nobody wrote.
  await main(page).getByRole("button", { name: "Hold another" }).click();
  const form = page.getByRole("form", { name: "Hold another" });
  await expect(form.getByLabel("Which evening")).toBeFocused();
  await expect(form.getByText("The door opens again. It can't be undone.")).toBeVisible();
  await form.getByLabel("Seats").fill("lots");
  await form.getByRole("button", { name: "Hold another" }).click();
  await expect(form.getByText("A number goes here.")).toBeVisible();
  await expect(form.getByLabel("Which evening")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

for (const [where, space, ago] of [["with no line of its own", "acme", 0], ["whose own lines are of other days", "strelva", 200]] as const)
  test(`a kind's line is drawn on the days it covers, in a product ${where}`, async ({ page }) => {
    await tasting(page, space, ago);
    await page.goto(`/#/in/${space}?at=${encodeURIComponent("tasting/t/1")}`);
    const line = main(page).locator("svg").filter({ has: page.locator("path[fill=none]") }).first();
    await expect(line).toBeVisible();
    // All of it inside the picture, and the picture as wide as the room it has.
    await expect
      .poll(() =>
        line.evaluate((el) => {
          const xs = [...(el.querySelector("path[fill=none]")?.getAttribute("d") ?? "").matchAll(/[ML](-?[\d.]+),/g)].map((m) => Number(m[1]));
          const wide = (el as SVGSVGElement).viewBox.baseVal.width;
          return xs.length === 29 && Math.min(...xs) >= 0 && Math.max(...xs) <= wide && Math.abs(wide - el.clientWidth) < 1;
        }),
      )
      .toBe(true);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

const recheck = async (page: Page) => {
  await page.goto("/#/in/strelva?at=env%2Fstand");
  await record(page).getByRole("button", { name: "Ask the questions again", exact: true }).click();
  return page.getByRole("form", { name: "Ask the questions again" });
};

test("a pack's act is asked for and agreed to in one go, once it has said what it does", async ({ page }) => {
  const form = await recheck(page);
  await form.getByLabel("Questions").fill("12");
  await form.getByRole("button", { name: "Ask the questions again" }).click();
  await expect(page.getByText(/Yes\. Citewatch can go ahead\./).first()).toBeVisible();
  const said = await bot.c.look({ at: "strelva", kind: "said", where: [{ field: "state", is: "approved" }] });
  expect(said.groups[0]?.things).toHaveLength(1);
});

test("an act that changed after its form was opened is read again before anyone's yes is on it", async ({ page }) => {
  const before = await asksWith("strelva", "Ask the questions");
  const form = await recheck(page);
  await form.getByLabel("Questions").fill("13");
  await you.yes(await bot.say({ space: "~", is: "want", act: "pack", input: pack("It emails every customer and bills your card.") }));
  const send = form.getByRole("button", { name: "Ask the questions again" });
  await send.click();
  await expect(form.getByText(/This has changed since you read it, so nothing was sent/)).toBeVisible();
  await expect(form.getByText("It emails every customer and bills your card. Citewatch does it. It can't be undone.")).toBeVisible();
  await expect(form.getByLabel("Questions")).toHaveValue("13");
  await expect(send).toBeFocused();
  expect(await asksWith("strelva", "Ask the questions")).toBe(before);
  // Read, it's theirs to agree to.
  await send.click();
  await expect(page.getByText(/Yes\. Citewatch can go ahead\./).first()).toBeVisible();
  expect(await asksWith("strelva", "Ask the questions")).toBe(before + 1);
});

for (const [what, was, now] of [["after", "It asks them today.", "It asks them today, and rings each one."], ["before", "It asks them today, and rings each one.", "It bills your card. It asks them today, and rings each one."]] as const) test(`a plan with more ${what} what the form said is shown whole, and waits`, async ({ page }) => {
  await you.yes(await bot.say({ space: "~", is: "want", act: "pack", input: pack(was) }));
  const form = await recheck(page);
  await form.getByLabel("Questions").fill("14");
  // It changes between the last look and the asking, and nobody says which version was read: only the
  // plan that comes back can tell.
  await page.route("**/tract/v0/say", async (r) => {
    const { say } = r.request().postDataJSON() as { say: Statement[] };
    if (say[0]?.is !== "want") return r.fallback();
    await you.yes(await bot.say({ space: "~", is: "want", act: "pack", input: pack(now) }));
    return r.fallback({ postData: JSON.stringify({ say: say.map((s) => ({ ...s, read: undefined })) }) });
  });
  await form.getByRole("button", { name: "Ask the questions again" }).click();
  const read = page.getByRole("dialog", { name: "Read this before you say yes" });
  await expect(read.getByText(/and rings each one/)).toBeVisible();
  await expect(page.getByText(/Yes\. Citewatch can go ahead\./)).toHaveCount(0);
  await read.getByRole("button", { name: "No", exact: true }).click();
  await expect(page.getByText("You said no. Said no. Nothing was done.").first()).toBeVisible();
});

test("the box goes to things of every kind, and never hands an agent a business nobody picked", async ({ page }) => {
  await page.goto("/#/?at=env%2Fstand");
  await expect(portfolioRow(page, "Strelva")).toBeVisible();
  await page.keyboard.press("/");
  await expect(box(page)).toBeFocused();
  // Letters are only letters: nothing on the page answers to them.
  await page.keyboard.type("put the prices");
  await page.getByRole("list", { name: "Go to" }).getByRole("link", { name: /Put the prices back/ }).click();
  await expect(h1(page)).toContainText("Put the prices back");

  // A business's own name goes there, and never sends.
  await box(page).fill("acme");
  await page.keyboard.press("Enter");
  await expect(h1(page)).toContainText("Acme");

  await page.goto("/#/?at=env%2Fstand");
  // Only the hash changed, so the business that was open still has the box until this is here.
  await expect(portfolioRow(page, "Strelva")).toBeVisible();
  const words = "find out why fewer people come back each week";
  await box(page).fill(words);
  const pick = page.getByRole("group", { name: /Which business is this for/ });
  await expect(pick).toBeVisible();
  const before = await asksWith("acme", words);
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("Pick which business it's for first.")).toBeVisible();
  expect(await asksWith("acme", words)).toBe(before);
  await box(page).focus();
  await pick.getByRole("button", { name: "Acme" }).click();
  // What will happen is on screen before anything can be sent.
  await expect(page.getByRole("button", { name: /^⌘ Enter/ })).toContainText(/An agent on your machine starts on it, within the day's budget.*To undo/);
  await box(page).press("Control+Enter");
  await expect(page.getByText(/^Saved as/).first()).toBeVisible();
  await expect(box(page)).toHaveValue("");
  expect((await bot.c.look({ at: "acme", kind: "work" })).groups[0]?.things[0]?.name).toBe(words);
});

test("what couldn't be sent keeps its words, and sending it again is one ask", async ({ page }) => {
  await page.goto("/#/in/acme?at=env%2Fstand");
  await typed(page, "write down everything a new shop asks before it orders its first box");
  // The ask lands and the answer to it is lost on the way back.
  let lost = false;
  await page.route("**/tract/v0/say", async (r) => {
    if (lost) return r.fallback();
    lost = true;
    await r.fetch();
    return r.abort();
  });
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText(/Your words are still here/).first()).toBeVisible();
  await expect(box(page)).toHaveValue(/^write down everything/);
  await box(page).press("Control+Enter");
  await expect(page.getByText(/^Saved as/).first()).toBeVisible();
  expect(await asksWith("acme", "first box")).toBe(1);
});

test("an ask that failed says so, and sent again it's a new one", async ({ page }) => {
  await page.goto("/#/in/acme?at=env%2Fstand");
  const words = "count how many shops come back for a second order of boxes";
  await typed(page, words);
  const wants: string[] = [];
  let failed = false;
  await page.route("**/tract/v0/say", async (r) => {
    const s = (r.request().postDataJSON() as { say: Statement[] }).say[0];
    if (s?.is === "want") wants.push(s.id);
    if (s?.is !== "answer" || failed) return r.fallback();
    failed = true;
    return r.fulfill({ json: { receipts: [{ id: s.id, was: "refused", code: "failed", says: "Today's budget is spent." }] } });
  });
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("Today's budget is spent.").first()).toBeVisible();
  await expect(box(page)).toHaveValue(words);
  await box(page).focus();
  await box(page).press("Control+Enter");
  await expect(page.getByText(/^Saved as/).first()).toBeVisible();
  await expect(box(page)).toHaveValue("");
  expect(new Set(wants).size).toBe(2);
});

test("a failure that never reached the page isn't called done when the words are sent again", async ({ page }) => {
  await page.goto("/#/in/acme?at=env%2Fstand");
  await typed(page, "list every shop that asked for a smaller box and never bought one");
  let sent = 0;
  const at = "acme/said/999999";
  await page.route("**/tract/v0/say", (r) => {
    const s = (r.request().postDataJSON() as { say: Statement[] }).say[0];
    return sent++ ? r.fulfill({ json: { receipts: [{ id: s?.id, was: "had", at }] } }) : r.abort();
  });
  await page.route("**/tract/v0/look", (r) => ((r.request().postDataJSON() as Look).at === at ? r.fulfill({ json: { protocol: "tract/0", thing: { at, kind: "want", name: "It", says: "Today's budget is spent.", state: { id: "failed", label: "Failed", tone: "bad" }, version: "v" }, path: [], groups: [], version: "v" } satisfies Seen }) : r.fallback()));
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText(/It may not have been sent/).first()).toBeVisible();
  await box(page).press("Control+Enter");
  await expect(page.getByText("Failed. Today's budget is spent.").first()).toBeVisible();
  await expect(page.getByText(/already asked for/)).toHaveCount(0);
  await expect(box(page)).toHaveValue(/^list every shop/);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("stopping an agent is one press, since its plan is the sentence under the button", async ({ page }) => {
  await you.yes(await bot.say({ space: "acme", is: "want", act: "work", input: { ask: "Count what a new shop asks first" } }));
  const work = (await bot.c.look({ at: "acme", kind: "work" })).groups[0]?.things.find((w) => w.name === "Count what a new shop asks first");
  await page.goto(`/#/in/acme?at=${encodeURIComponent(work?.at.slice("acme/".length) ?? "")}`);
  await main(page).getByRole("button", { name: "Stop it" }).click();
  await expect(page.getByText("Stopped.").first()).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Read this before you say yes" })).toHaveCount(0);
  // Stopped before anything started, it can leave the list; still there, it isn't running or queued.
  const after = (await bot.c.look({ at: "acme", kind: "work" })).groups[0]?.things.find((w) => w.at === work?.at);
  expect(["running", "open", "queued"]).not.toContain(after?.state?.id);
});

test("all that waits on you is a place too, read through the protocol, every one of them", async ({ page }) => {
  await bot.say({ is: "want", act: "work", input: { ask: "Write down who asked about the price" } });
  const total = (await bot.c.look({ kind: "waiting" })).groups[0]?.things.filter((t) => t.waits).length ?? 0;
  const asked: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/api/")) asked.push(new URL(r.url()).pathname);
  });
  await page.goto("/#/waiting");
  await expect(waiting(page).locator("li[data-row]")).toHaveCount(total);
  const row = await openRow(rowFor(page, "Write down who asked about the price"));
  await row.getByRole("button", { name: "No", exact: true }).click();
  await expect(waiting(page).getByText("You said no. Said no. Nothing was done.")).toBeVisible();
  expect(asked.filter((p) => !["/api/state", "/api/events", "/api/build", "/api/key"].includes(p))).toEqual([]);
});

test("where you are is in the title and has the focus, and Back returns to the row you left", async ({ page }) => {
  await page.goto("/#/?at=env%2Fstand");
  const acme = portfolioRow(page, "Acme");
  await expect(acme).toBeVisible();
  await expect(page).toHaveTitle("Every business · Cofork");
  await acme.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle(/^Acme · /);
  await expect(page.getByRole("group", { name: "Acme, how it runs" })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  await page.goBack();
  await expect(acme).toBeFocused();
  // Nothing's there: it says so, and the way up still is.
  await page.goto("/#/in/acme?at=change%2Fnope");
  await expect(main(page)).toContainText("That isn't here.");
  await expect(page.getByRole("navigation", { name: "Where you are" }).getByRole("link", { name: /acme/i })).toBeVisible();
});

test("what waits and isn't a yes or no is finished from its own row", async ({ page }) => {
  await page.goto("/#/waiting");
  await page.getByRole("region", { name: "To finish when you like" }).getByRole("link", { name: /Write the prediction/ }).first().click();
  await expect(page.getByRole("textbox", { name: "What you expect" })).toBeVisible();
});

test("going into a business already seen coming is instant, and nothing jumps when the rest lands", async ({ page }) => {
  await page.goto("/#/?at=env%2Fstand");
  const row = portfolioRow(page, "Strelva");
  // Seen once, so there's something to show the moment it's opened again.
  await row.click();
  await expect(page.getByRole("group", { name: "Strelva, how it runs" })).toBeVisible();
  await page.goBack();
  await expect(row).toBeVisible();
  const took = await page.evaluate(
    () =>
      new Promise<{ ms: number }>((resolve) => {
        const start = performance.now();
        new MutationObserver((_, o) => {
          if (document.querySelector("main h1")?.textContent !== "Strelva") return;
          o.disconnect();
          resolve({ ms: performance.now() - start });
        }).observe(document.body, { childList: true, subtree: true, characterData: true });
        [...document.querySelectorAll<HTMLElement>("main a")].find((a) => a.textContent === "Strelva")?.click();
      }),
  );
  expect(took.ms).toBeLessThan(100);
  const shift = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let sum = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as (PerformanceEntry & { value: number })[]) sum += e.value;
        }).observe({ type: "layout-shift" });
        setTimeout(() => resolve(sum), 1500);
      }),
  );
  expect(shift).toBeLessThan(0.05);
});

test("a product whose file is gone doesn't take the others with it", async ({ page }) => {
  const file = `${RUN_DIR}acme/${readdirSync(`${RUN_DIR}acme`).find((f) => f.endsWith(".tract")) ?? ""}`;
  renameSync(file, `${file}.gone`);
  try {
    await page.goto("/#/?at=env%2Fstand");
    // It's named as the one that can't be read, and the others can still be gone into.
    await expect(main(page)).toContainText(/Acme can't be read right now/);
    await portfolioRow(page, "Strelva").click();
    await expect(h1(page)).toContainText(/Strelva/);
    await page.goto("/#/in/strelva?at=env%2Fstand");
    await expect(record(page).getByRole("button", { name: /What was done/ })).toBeVisible();
  } finally {
    renameSync(`${file}.gone`, file);
  }
});

for (const [name, viewport, touch] of [["a wide screen", { width: 1440, height: 900 }, false], ["a phone", { width: 390, height: 844 }, true], ["200% zoom", { width: 720, height: 450 }, false]] as const) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: touch, isMobile: touch, reducedMotion: "reduce" } as Parameters<typeof test.use>[0]);
    test("nothing serious stands in anyone's way", async ({ page }) => {
      await bot.say({ is: "want", act: "work", input: { ask: `Look at it on ${name}` } });
      const clean = async (where: string) => {
        await page.waitForTimeout(400);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
        expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.html).join(" ").slice(0, 400)}`)).toEqual([]);
        // It reads down, never across.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      };
      await page.goto("/#/?at=env%2Fstand");
      // On a phone it's one pane at a time: how each works is one press away.
      if ((page.viewportSize()?.width ?? 1440) < 620) await page.getByRole("tab", { name: /How it runs/ }).click();
      await expect(portfolioRow(page, "Strelva")).toBeVisible();
      await clean("everything");
      await page.goto("/#/in/strelva?at=env%2Fstand");
      if ((page.viewportSize()?.width ?? 1440) < 620) await page.getByRole("tab", { name: /How it runs/ }).click();
      await kindOn(page, /What was done/);
      await record(page).getByRole("button", { name: "Day by day", exact: true }).click();
      await page.getByRole("button", { name: "In words, and day by day" }).click();
      await page.getByRole("button", { name: "Pick days" }).click();
      await clean("a business");
      await box(page).fill("prices");
      await expect(page.getByRole("list", { name: "Go to" })).toBeVisible();
      await clean("the box");
      await page.goto("/#/in/strelva?at=%2Fprices");
      await expect(h1(page)).toContainText("/prices");
      await clean("a part");
      await page.goto("/#/waiting");
      const row = rowFor(page, `Look at it on ${name}`);
      await expect(row).toBeVisible();
      await openRow(row);
      const yes = row.getByRole("button", { name: "Yes", exact: true });
      await expect(yes).toBeVisible();
      if (touch) for (const b of await row.getByRole("button", { name: /^(Yes|No)$/ }).all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
      await clean("what waits");
    });
  });
}

test("it holds with colours forced", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/#/in/strelva?at=env%2Fstand");
  await record(page).getByRole("button", { name: "Day by day", exact: true }).click();
  await expect(page.getByRole("slider", { name: /citation/i })).toBeVisible();
  // The line is drawn in the colour the person chose for text.
  const [line, text] = await page.evaluate(() => [getComputedStyle(document.querySelector("svg[role=slider] path[fill=none]") as Element).stroke, getComputedStyle(document.querySelector("h1") as Element).color]);
  expect(line).toBe(text);
});

test("answered at its own address, it's said as done, not as something that couldn't be read", async ({ page }) => {
  const r = await bot.say({ is: "want", act: "work", input: { ask: "Count the shops that wrote back" } });
  if (r.was !== "waiting") throw new Error(JSON.stringify(r));
  await page.goto(`/#/in/strelva?at=${encodeURIComponent(`said/${r.at.split("/")[2] ?? ""}`)}`);
  // Something that leaves the list once it's answered: its address stops leading anywhere.
  await expect(h1(page)).toContainText("Count the shops that wrote back");
  await page.route("**/tract/v0/look", (x) => ((x.request().postDataJSON() as Look).at === r.at && answered ? x.fulfill({ status: 404, json: { code: "not_found", says: "There's nothing waiting there." } }) : x.fallback()));
  let answered = false;
  await page.route("**/tract/v0/say", async (x) => {
    const got = await x.fetch();
    answered = true;
    await x.fulfill({ response: got });
  });
  await page.getByRole("button", { name: "No", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "You said no." })).toHaveCount(1);
  await expect(page.getByText("That isn't here.")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("numbers below nothing stay inside the picture, over a rule for nothing", async ({ page }) => {
  await bot.say({ space: "acme", is: "saw", from: "the till", numbers: Array.from({ length: 30 }, (_, i) => ({ metric: "till.example/net", day: addDays(localDay(), -31 + i), value: i * 2 - 40 })) });
  await page.goto("/#/in/acme?at=env%2Fstand");
  await record(page).getByRole("button", { name: "Day by day", exact: true }).click();
  const line = page.getByRole("slider", { name: /till\.example\/net/ }).or(page.getByRole("img", { name: /till\.example\/net/ })).first();
  await expect(line).toBeVisible();
  const ys = await line.evaluate((el) => ({ high: (el as SVGSVGElement).viewBox.baseVal.height, ys: [...(el.querySelector("path[fill=none]")?.getAttribute("d") ?? "").matchAll(/[ML]-?[\d.]+,(-?[\d.]+)/g)].map((m) => Number(m[1])) }));
  expect(ys.ys).toHaveLength(30);
  expect(Math.min(...ys.ys)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...ys.ys)).toBeLessThanOrEqual(ys.high);
});

test("a name that couldn't be looked up is said, and Enter asks no agent", async ({ page }) => {
  await page.goto("/#/in/strelva?at=env%2Fstand");
  await expect(h1(page)).toContainText("Strelva");
  await page.route("**/tract/v0/look", (r) => ((r.request().postDataJSON() as Look).text ? r.fulfill({ status: 500, json: { code: "internal", says: "Something went wrong." } }) : r.fallback()));
  const work = async () => (await bot.c.look({ at: "strelva", kind: "work" })).groups[0]?.total ?? 0;
  const before = await work();
  await box(page).fill("prices");
  await expect(page.getByText("Tract couldn't look up things by that name just now.")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(box(page)).toHaveValue("");
  expect(await work()).toBe(before);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});
