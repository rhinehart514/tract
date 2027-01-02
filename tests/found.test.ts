// What's on a computer, read as the businesses it could be (docs/adr/0062): what each file is taken to
// say, which folders are one business, what's never opened, and what bringing one in keeps.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeHome } from "../scripts/demohome.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { askFor, businessesIn, drawnAs, isLikely, isNew, missingFrom, packagesIn, priceOn, roadOf, stemOf, whoIn, type Folder, type Found, type Sign } from "../src/core/found.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt, Statement, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { createProjects, historyFrom } from "../src/truth/found.ts";

const TODAY = "2026-12-31";
const pkg = (deps: string[], more: Record<string, unknown> = {}) => JSON.stringify({ dependencies: Object.fromEntries(deps.map((d) => [d, "1"])), ...more });
const folder = (name: string, files: Record<string, string>, over: Partial<Folder> = {}): Folder => ({
  dir: `/home/sam/code/${name}`, name, day: "2026-12-30", tract: false, files, top: Object.keys(files).map((f) => f.split("/")[0] ?? f),
  says: { name: null, promise: null, from: { name: null, promise: null } }, remote: null,
  history: { first: "2026-10-01", last: "2026-12-30", days: 9, changes: 20, weeks: Array.from({ length: 12 }, () => 1) }, people: ["sam@example.com"], mine: ["sam@example.com"], ...over,
});
const one = (f: Folder): Found => businessesIn([f], [], TODAY)[0] as Found;
const has = (f: Found, is: Sign["is"]) => f.signs.find((s) => s.is === is)?.what;

describe("what a file says", () => {
  it("a way to pay, whatever it's built with", () => {
    for (const [path, text, what] of [
      ["package.json", pkg(["next", "@stripe/stripe-js"]), "Stripe"],
      ["requirements.txt", "flask==3.0\nstripe>=9\n", "Stripe"],
      ["pyproject.toml", '[project]\ndependencies = [\n  "fastapi",\n  "stripe>=9",\n]\n', "Stripe"],
      ["Gemfile", "gem 'rails'\ngem 'stripe'\n", "Stripe"],
      ["package.json", pkg(["expo", "react-native-purchases"]), "RevenueCat"],
      ["index.html", '<a href="https://buy.stripe.com/abc">Buy</a>', "Stripe"],
      ["index.html", '<a href="https://sam.gumroad.com/l/book">Get it</a>', "Gumroad"],
      ["package.json", pkg(["next", "@lemonsqueezy/lemonsqueezy.js"]), "Lemon Squeezy"],
    ] as const) expect([path, has(one(folder("pantry", { [path]: text })), "pays")]).toEqual([path, what]);
    expect(has(one(folder("pantry", { "package.json": pkg(["next", "striped-table"]) })), "pays")).toBeUndefined();
    expect(packagesIn("package.json", "{ not json")).toEqual([]);
  });
  it("a price a visitor sees, and not an example, a saving or what somebody earns", () => {
    for (const [text, price] of [
      ["<b>$19</b><span>/month</span>", "$19/month"], ["Only €8 per month", "€8/month"], ["$5 a week", "$5/week"], ["from $12/mo, or $99/yr", "$12/month"], ["£1,200 per year", "£1,200/year"],
      ["Save $40 a month", null], ["worth $300 per month", null], ["Shops earn $900 a month", null], ["$45,000 per year", null], ["$19 in the bank", null],
    ] as const) expect([text, priceOn("app/page.tsx", text)]).toEqual([text, price]);
    expect(priceOn("app/pricing/page.tsx", "<h1>$49</h1>")).toBe("$49");
  });
  it("its own address, and never somebody else's", () => {
    for (const [path, text, at] of [
      ["CNAME", "pantry.app\n", "pantry.app"], ["index.html", '<link rel="canonical" href="https://www.pantry.app/">', "pantry.app"], ["app/layout.tsx", 'metadataBase: new URL("https://pantry.app")', "pantry.app"],
      ["public/robots.txt", "Sitemap: https://pantry.app/sitemap.xml", "pantry.app"], ["package.json", JSON.stringify({ homepage: "https://pantry.app" }), "pantry.app"], ["wrangler.toml", 'routes = ["pantry.app/*"]', "pantry.app"], ["README.md", "Live at https://pantry.app", "pantry.app"],
      ["README.md", "Built with https://nextjs.org and https://acme.com", undefined], ["package.json", JSON.stringify({ homepage: "https://github.com/sam/pantry" }), undefined], ["index.html", '<a href="https://rival.io">See them</a>', undefined],
    ] as const) expect([path, text, has(one(folder("pantry", { [path]: text })), "live")]).toEqual([path, text, at]);
  });
  it("on a host without an address is set up, not online", () => expect(one(folder("pantry", { "vercel.json": "{}", "package.json": pkg(["next"]) })).missing.says).toBe("It's set up on Vercel, with nothing to buy."));
  it("its name, and never a whole headline", () => {
    const LONG = "The Kitchen List You Share From Your Phone";
    for (const [says, promise, name] of [
      [LONG, "Pantry is a shared list for a kitchen.", "Pantry"], [LONG, "Pantry Pal helps you cook what you have.", "Pantry Pal"], [LONG, "Pantry lets a house share one list.", "Pantry"], [LONG, "This is a shared list for a kitchen.", "Larder web"], [LONG, "Share one list with the house.", "Larder web"],
      ["Pantry | The list you share", "Pantry is a list.", "Pantry"], ["Pantry", "", "Pantry"], ["larder-web", "", "Larder web"],
    ] as const) expect([says, promise, one(folder("larder-web", { "index.html": "" }, { says: { name: says, promise, from: { name: "index.html", promise: "index.html" } } })).name]).toEqual([says, promise, name]);
  });
  it("who it's for, however it's put", () => {
    for (const [text, who] of [
      ["The week's rota for small cafes, filled in by text", "Small cafes"], ["Helps independent landlords collect rent", "Independent landlords"], ["Allergen labels home bakers can print", "Home bakers"], ["A list that new parents share", "New parents"],
      ["Booking software barbers use every day", "Barbers"], ["Scheduling for dog groomers and vets", "Dog groomers and vets"], ["Invoices freelancers can send from a phone", "Freelancers"],
      ["See what people use your app for", ""], ["Tools so that teams can move faster", ""], ["Lets users open files", ""], ["For when you need it", ""],
    ] as const) expect([text, whoIn(text)]).toEqual([text, who]);
  });
});

describe("what's missing", () => {
  const sign = (is: Sign["is"], what: string): Sign => ({ is, what, from: "x" });
  const all = [sign("live", "pantry.app"), sign("price", "$9/month"), sign("pays", "Stripe"), sign("counted", "Plausible")];
  it("is the first thing a buyer would be stopped by", () => {
    expect(["live", "price", "pays", "counted", "none"]).toEqual([missingFrom([], "web"), missingFrom(all.slice(0, 1), "web"), missingFrom(all.slice(0, 2), "web"), missingFrom(all.slice(0, 3), "web"), missingFrom(all, "web")].map((m) => m.is));
    expect(roadOf(all)).toBe(4);
  });
  it("never says anybody came or paid", () => expect(missingFrom(all, "web").says).toBe("Everything to sell it is there. Who has come and paid isn't known here yet."));
  it("asks an agent for a draft or a branch, and leaves what's public, paid or sent to the person", () => {
    for (const is of ["live", "price", "pays", "counted", "none"] as const) expect(askFor({ is, next: "X" }).ask).toMatch(/Don't (publish|change what people see|make|send)|don't make one/);
  });
});

describe("which folders are one business", () => {
  const at = (...fs: Folder[]) => businessesIn(fs, [], TODAY).map((f) => [f.name, f.also.length]);
  it("a site and its server beside each other", () => {
    const [f, ...rest] = businessesIn([folder("pantry-web", { "package.json": pkg(["next"]), CNAME: "pantry.app" }), folder("pantry-api", { "package.json": pkg(["hono", "stripe"]) })], [], TODAY);
    expect(rest).toEqual([]);
    expect([f?.name, f && has(f, "live"), f && has(f, "pays"), f?.signs.find((s) => s.is === "live")?.from]).toEqual(["Pantry", "pantry.app", "Stripe", "pantry-web/CNAME"]);
  });
  it("two copies of one repo, and two goes at one address", () => {
    expect(at(folder("pantry", { "a.ts": "" }, { remote: "github.com/sam/pantry" }), folder("pantry-copy", { "a.ts": "" }, { remote: "github.com/sam/pantry" }))).toHaveLength(1);
    expect(at(folder("old-go", { CNAME: "pantry.app" }), folder("new-go", { CNAME: "pantry.app" }))).toHaveLength(1);
  });
  it("not two that only sound alike", () => {
    expect(at(folder("my-app", { "index.html": "a" }), folder("my-site", { "index.html": "b" }))).toHaveLength(2);
    expect(stemOf("my-app")).toBeNull();
  });
  it("leaves out what's here already, and what's part of it", () => expect(businessesIn([folder("pantry-web", { "index.html": "" }), folder("pantry-api", { "a.ts": "" })], ["/home/sam/code/pantry-web"], TODAY)).toEqual([]));
  it("a copy of somebody else's project is never likely, however much it sells", () => {
    const f = one(folder("big-thing", { "package.json": pkg(["next", "stripe", "@vercel/analytics"]), CNAME: "bigthing.io" }, { people: ["a@x.io", "b@x.io", "c@x.io"] }));
    expect([f.history?.theirs, isLikely(f, TODAY)]).toEqual([true, false]);
  });
  it("a folder holding several businesses' sites isn't any one of them", () => expect(has(one(folder("work", { "pantry/index.html": '<link rel="canonical" href="https://pantry.app">', "kiln/index.html": '<link rel="canonical" href="https://kiln.shop">' })), "live")).toBeUndefined());
  it("files with nothing to open say so, and aren't likely", () => {
    const f = one(folder("dotfiles", { "README.md": "# dotfiles" }));
    expect([f.sort, f.missing.says, isLikely(f, TODAY)]).toEqual(["files", "Files, with no app or site found in them.", false]);
  });
  it("is new for thirty days", () => {
    const began = (first: string) => isNew(one(folder("p", { "index.html": "" }, { history: { first, last: TODAY, days: 2, changes: 3, weeks: [] } })), TODAY);
    expect([began("2026-12-05"), began("2026-11-20")]).toEqual([true, false]);
  });
  it("is drawn with what's known and a question mark for what isn't", () => {
    const m = drawnAs(one(folder("pantry", { CNAME: "pantry.app", "pricing.html": "$9 a month", "index.html": '<meta name="description" content="What\'s for dinner from what you have, for busy parents">' })), TODAY);
    expect(m.parts.find((p) => p.kind === "offer")?.name).toBe("What's for dinner from what you have, for busy parents");
    expect(m.parts.some((p) => p.kind === "who" && p.name === "Busy parents")).toBe(true);
    expect(m.parts.find((p) => p.kind === "price")?.nums[0]?.v).toBe(9);
    expect([m.holds.part, m.money.lines[0]?.num.v]).toEqual(["money", null]);
  });
});

it("the history of a folder is its days, its weeks and who", () => {
  const h = historyFrom("2026-12-30\tsam@x.io\tSam\n2026-12-30\tsam@x.io\tSam\n2026-10-10\tann@x.io\tAnn\nnonsense\n", TODAY);
  expect([h?.history.changes, h?.history.days, h?.history.first, h?.history.weeks.at(-1), h?.history.weeks[0], h?.people]).toEqual([3, 2, "2026-10-10", 2, 1, ["sam@x.io", "sam", "ann@x.io", "ann"]]);
  expect(historyFrom("", TODAY)).toBeNull();
});

describe("on a computer", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "tract-found-")));
  const home = join(root, "home");
  let gtm: Gtm;
  let env: Env;
  const agent: Speaker = { key: "mcp:c", who: { name: "Claude", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
  let you: Speaker;
  let key: CryptoKey;
  const look = async (from = you): Promise<Thing[]> => (await env.look({ kind: "found", limit: 200 }, from)).groups.find((g) => g.kind === "found")?.things ?? [];
  const say = async (s: Record<string, unknown>, from = you): Promise<Receipt> => (await env.say([{ id: newId(), space: "~", ...s } as Statement], from))[0] as Receipt;
  // Theirs is asked for and said yes to, as the app does in one press.
  const want = async (act: string, input: Record<string, unknown>, from = you, on?: string): Promise<Receipt> => {
    const space = on ?? "~";
    const r = await say({ is: "want", space, act, input, ...(on ? { on } : {}) }, from);
    if (r.was !== "waiting" || from !== you) return r;
    const a = { to: r.at, yes: true, digest: r.digest };
    return say({ is: "answer", space, ...a, signed: await signAnswer(key, a) });
  };
  const named = async (name: string) => (await look()).find((t) => t.name === name) as Thing;
  const put = (path: string, text: string) => (mkdirSync(dirname(join(home, path)), { recursive: true }), writeFileSync(join(home, path), text));
  beforeAll(async () => {
    makeHome(home);
    put("Projects/shiftboard/.env", "STRIPE_SECRET_KEY=sk_live_canary\n");
    put(".claude/projects/-home/chat.jsonl", '{"text":"chat canary"}\n');
    put(".claude.json", JSON.stringify({ projects: { [join(home, "elsewhere/kiln")]: {} } }));
    put("elsewhere/kiln/index.html", "<title>Kiln</title>");
    process.env.TRACT_HOME = home;
    process.env.TRACT_FOLDER = join(root, "businesses");
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
    env = createEnv(gtm);
    const k = await makeKey();
    key = k.key.privateKey;
    you = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
  });
  afterAll(() => {
    process.env.TRACT_HOME = "off";
    delete process.env.TRACT_FOLDER;
    rmSync(root, { recursive: true, force: true });
  });

  it("finds each project once, the likeliest first, and where an agent has worked outside the usual folders", async () => {
    const all = await look();
    expect(all.slice(0, 3).map((t) => t.name).sort()).toEqual(["Plotpoint", "Shiftboard", "Tinybatch"]);
    expect(all.map((t) => t.name)).toContain("Kiln");
    expect(all.filter((t) => t.name.startsWith("Tinybatch"))).toHaveLength(1);
    expect((await named("Tinybatch")).more?.join("\n")).toContain("Takes payment: Stripe (tinybatch-api/package.json)");
    expect((await named("Plotpoint")).state?.label).toBe("New");
  });
  it("is the very same list until something in it moves, however many ask at once", async () => {
    const here = createProjects(home);
    const [a, b] = await Promise.all([here.all(), here.all()]);
    expect(a).toBe(b);
    expect(await here.all()).toBe(a);
    put("elsewhere/kiln/about.html", "<title>About Kiln</title>");
    expect(await here.all()).not.toBe(a);
  });
  it("opens no secret and no chat", async () => {
    const read = await createProjects(home).all();
    expect(JSON.stringify(read)).toContain("shiftboard.cafe");
    expect(JSON.stringify(read)).not.toContain("canary");
    expect(read.flatMap((f) => Object.keys(f.files)).filter((f) => f.includes(".env"))).toEqual([]);
  });
  it("is only for whoever may read everything", async () => expect(await look({ ...agent, reads: ["kit"] })).toEqual([]));
  it("finds nothing where there's no computer to look on", async () => {
    expect(await createProjects("off").all()).toEqual([]);
    process.env.COFORK_BOX = "1";
    try { expect(await createProjects(home).all()).toEqual([]); } finally { delete process.env.COFORK_BOX; }
  });
  it("one that's not a business stays left out, and can be put back", async () => {
    const id = (await named("Rename photos")).at.split("/").at(-1);
    expect((await want("leave-out", { id })).was).toBe("done");
    expect((await named("Rename photos")).state?.id).toBe("left-out");
    await want("leave-out", { id, back: true });
    expect((await named("Rename photos")).state?.id).not.toBe("left-out");
    expect((await want("leave-out", { id: "nobody" })).was).toBe("refused");
  });
  it("an agent can't bring one in by itself", async () => {
    const t = await named("Shiftboard");
    const r = await want("bring-in", (t.data as { input: Record<string, unknown> }).input, agent);
    expect(r.was).toBe("waiting");
  });
  it("brought in, it keeps everything it was shown with, changes no code, and has one thing to do", async () => {
    const dir = join(home, "Projects/shiftboard");
    const t = await named("Shiftboard");
    const r = await want("bring-in", (t.data as { input: Record<string, unknown> }).input);
    expect(r).toMatchObject({ was: "done" });
    const space = /is in: ([^\s]+?)\.(\s|$)/.exec((r as { says: string }).says)?.[1] ?? "";
    expect(await gtm.truth.offer(space)).toMatchObject({ price: "$19/month", primaryPromise: "The week's rota for small cafes, filled in by text message" });
    const m = ((await env.look({ at: `${space}/business/now` }, you)).thing?.data as { model: ReturnType<typeof drawnAs> }).model;
    expect(m.parts.filter((p) => ["offer", "who", "price"].includes(p.kind)).filter((p) => p.state === "gap")).toEqual([]);
    expect(m.holds.says).toBe("It says $19/month, with no way to pay it.");
    expect(execFileSync("git", ["-C", dir, "diff", "--name-only"], { encoding: "utf8" })).toBe("");
    expect((await look()).some((x) => x.name === "Shiftboard")).toBe(false);

    const next = async () => (await env.look({ at: space, kind: "next" }, you)).groups.find((g) => g.kind === "next")?.things ?? [];
    const move = (await next()).find((x) => (x.data as { kind: string }).kind === "missing");
    expect(move?.name).toBe("Add a way to pay");
    const press = (move?.data as { press: { act: string; on: string; input: Record<string, unknown> }[] }).press[0];
    expect((await want(press?.act ?? "", press?.input ?? {}, you, press?.on)).was).toBe("done");
    expect((await next()).some((x) => (x.data as { kind: string }).kind === "missing")).toBe(false);
  });
  it("a site brought in is still read with the server beside it", async () => {
    const r = await want("bring-in", ((await named("Tinybatch")).data as { input: Record<string, unknown> }).input);
    const space = /is in: ([^\s]+?)\.(\s|$)/.exec((r as { says: string }).says)?.[1] ?? "";
    const m = ((await env.look({ at: `${space}/business/now` }, you)).thing?.data as { model: ReturnType<typeof drawnAs> }).model;
    expect([m.holds.says, m.parts.find((p) => p.kind === "way")?.name]).toEqual(["Stripe is in it, and no price could be found.", "tinybatch.shop"]);
  });
  it("one begun since is there the next time anybody looks", async () => {
    put("code/latecomer/index.html", "<title>Latecomer</title>");
    expect((await look()).some((t) => t.name === "Latecomer")).toBe(true);
    expect(existsSync(join(home, "code/latecomer/latecomer.tract"))).toBe(false);
    expect(readFileSync(join(home, "code/latecomer/index.html"), "utf8")).toBe("<title>Latecomer</title>");
  });
});
