// Anything from outside, brought in and worked with through the protocol (src/env/brought.ts), read by
// link (src/signal/bring.ts), and what every surface says of itself (src/core/brief.ts).

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { briefOf, foldsOf, glanceOf, type Told } from "../src/core/brief.ts";
import type { Surface } from "../src/core/workspace.ts";
import { again } from "../src/env/broughtstore.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import type { Look, Receipt, Seen } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { readLink, type Readers } from "../src/signal/bring.ts";

const pages: Record<string, string> = {
  "https://rival.example/pricing": "<html><head><title>Rival pricing</title></head><body><nav>Home Prices</nav><main><h1>Pricing</h1><p>Pick a plan that fits the way you work.</p><h2>Starter</h2><p>$19 a month for one kitchen, billed monthly, with help by email.</p><h2>Pro</h2><p>$79 a month for five kitchens.</p></main></body></html>",
  "https://empty.example/": "<html><body><div id=root></div><script>app()</script></body></html>",
  "https://rival.example/data.csv": "City,Orders\nBuffalo,12\nErie,4\n",
  "https://docs.google.com/spreadsheets/d/abc/export?format=csv&gid=7": "Name,Spend\nAnn,$40\nBo,$60\n",
  "https://api.github.com/repos/acme/kit/issues?state=open&sort=reactions-%2B1&direction=desc&per_page=100": JSON.stringify([
    { title: "Export to CSV", body: "We need it for the accountant.", created_at: "2026-11-01T00:00:00Z", html_url: "https://github.com/acme/kit/issues/4", user: { login: "ann" }, comments: 12, reactions: { "+1": 88 }, labels: [{ name: "feature" }] },
    { title: "Bump deps", pull_request: {}, comments: 0 },
  ]),
  "https://hn.algolia.com/api/v1/items/42": JSON.stringify({ title: "Ask HN: mice", author: "ann", created_at: "2026-12-01T00:00:00Z", text: "How?", children: [{ id: 43, author: "bo", created_at: "2026-12-02T00:00:00Z", text: "Steel <i>wool</i>.", children: [{ id: 44, author: "cy", created_at: "2026-12-02T00:00:00Z", text: "Seconded.", children: [] }] }] }),
};
const readers: Readers = {
  page: (url) => (pages[url] === undefined ? Promise.reject(new Error("the page isn't there")) : Promise.resolve(pages[url])),
  thread: () => Promise.resolve({ source: "Reddit", older: 0, note: "", items: { post: { id: "x", title: "Mice again", subreddit: "pestcontrol", author: "ann", url: "https://reddit.com/x", day: "2026-12-01", score: 40, comments: 1, text: "Every winter.", utc: 0 }, comments: [{ author: "bo", day: "2026-12-01", score: 9, text: "I pay $200 a visit.", depth: 0 }] } }),
  posts: () => Promise.resolve([]),
};

describe("a link, as parts", () => {
  const read = (url: string) => readLink(url, readers);
  it("a rival's page is its sections, with the first price in each", async () => {
    const b = await read("https://rival.example/pricing");
    expect(b.name).toBe("Rival pricing");
    expect(b.items.map((i) => [i.name, i.values.price])).toEqual([["Pricing", undefined], ["Starter", 19], ["Pro", 79]]);
  });
  it("a repo is what people ask it for, and not the changes to it", async () => {
    const b = await read("https://github.com/acme/kit");
    expect(b.items.map((i) => [i.name, i.values.votes, i.values.comments, i.url])).toEqual([["Export to CSV", 88, 12, "https://github.com/acme/kit/issues/4"]]);
  });
  it("a thread is its post and its replies, all the way down", async () => {
    expect((await read("https://www.reddit.com/r/pestcontrol/comments/abc123/mice/")).items.map((i) => [i.by, i.values.score])).toEqual([["ann", 40], ["bo", 9]]);
    expect((await read("https://news.ycombinator.com/item?id=42")).items.map((i) => i.name)).toEqual(["Ask HN: mice How?", "Steel wool.", "Seconded."]);
  });
  it("a shared sheet and a file on the web are rows", async () => {
    expect((await read("https://docs.google.com/spreadsheets/d/abc/edit#gid=7")).items.map((i) => i.values.spend)).toEqual([40, 60]);
    expect((await read("https://rival.example/data.csv")).items.map((i) => i.name)).toEqual(["Buffalo", "Erie"]);
  });
  it("says so when a page has nothing to read", () => expect(read("https://empty.example/")).rejects.toThrow(/only draws itself in a browser/));
});

describe("brought in", () => {
  const root = mkdtempSync(join(tmpdir(), "tract-bring-"));
  let gtm: Gtm;
  let env: Env;
  const as = (name: string, people: string[] | null = null): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people });
  const me = as("Claude Code");
  const say = async (act: string, input: Record<string, unknown> = {}, on?: string, from = me): Promise<Receipt> => (await env.say([{ id: newId(), space: "kit", is: "want", act, input, ...(on ? { on } : {}) }], from))[0] as Receipt;
  const done = async (...a: Parameters<typeof say>): Promise<string> => {
    const r = await say(...a);
    if (r.was !== "done") throw new Error(JSON.stringify(r));
    return r.says;
  };
  const look = (q: Look, from = me): Promise<Seen> => env.look(q, from);
  const csv = "Customer,Spend,Joined\nAnn,$1200,2026-12-01\nBo,$300,2026-11-02\nCy,$40,2026-10-02\n";
  beforeAll(async () => {
    process.env.TRACT_FOLDER = join(root, "businesses");
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]), { brought: readers });
    env = createEnv(gtm);
    const { startFolder } = await import("../src/truth/start.ts");
    await gtm.truth.register(startFolder("Kit", []));
  });
  afterAll(() => {
    delete process.env.TRACT_FOLDER;
    rmSync(root, { recursive: true, force: true });
  });

  it("a sheet lands in the workspace as rows, at once, with what it comes to", async () => {
    expect(await done("import", { name: "customers.csv", text: csv })).toBe("“customers.csv” is here: 3 rows. kit/surface/main.customers-csv. To quote it or build on it: kit/source/customers.");
    const w = await look({ at: "kit/workspace/main" });
    const g = w.groups.find((x) => x.kind === "customers-csv");
    expect(g?.things.map((t) => t.name)).toEqual(["Ann", "Bo", "Cy"]);
    expect(g?.things[0]?.more).toEqual([]);
    expect(w.thing?.more?.find((m) => m.startsWith("customers.csv"))).toContain("3 rows");
    const s = await look({ at: "kit/source/customers" });
    expect(s.thing?.says).toBe("3 rows. Spend: $1,540 in all, $300 in the middle.");
    expect(s.thing?.can?.map((c) => c.act)).toEqual(["explore", "transform", "direct", "take-out"]);
  });
  it("rows are found, filtered and ordered like anything else, and one is read whole", async () => {
    const where = [{ field: "from", is: "customers" }];
    expect((await look({ at: "kit", kind: "item", where: [...where, { field: "spend", over: 100 }], order: { by: "spend", up: true } })).groups[0]?.things.map((t) => t.name)).toEqual(["Bo", "Ann"]);
    expect((await look({ at: "kit", kind: "item", where: [{ field: "from", is: "nothing" }] })).groups[0]?.total ?? 0).toBe(0);
    const one = await look({ at: "kit/item/customers.1" });
    expect(one.thing?.more?.[0]).toContain("Spend: $1200");
    expect(one.thing?.can?.map((c) => c.act)).toContain("idea");
  });
  it("the words are kept once: what was said has only their mark, and saying it again changes nothing", async () => {
    const s = { id: newId(), space: "kit", is: "want", act: "import", input: { name: "once.csv", text: csv } };
    expect((await env.say([s], me))[0]?.was).toBe("done");
    expect((await env.say([s], me))[0]?.was).toBe("had");
    expect((await env.say([{ ...s, input: { ...s.input, text: `${csv}Di,$1,2026-01-01\n` } }], me))[0]).toMatchObject({ was: "refused", code: "same_id" });
    const said = JSON.stringify(await gtm.statements.list("kit"));
    expect(said).toContain("sha256:");
    expect(said).not.toContain("$1200");
  });
  it("a link read again keeps what was there and says what's new, in one place", async () => {
    await done("import", { url: "https://rival.example/data.csv" });
    pages["https://rival.example/data.csv"] = "City,Orders\nAkron,9\nBuffalo,12\n";
    expect(await done("read-again", {}, "kit/source/data")).toMatch(/1 new, 1 gone/);
    const g = (await look({ at: "kit/workspace/main" })).groups.filter((x) => x.label === "data.csv");
    expect(g).toHaveLength(1);
    expect(g[0]?.things.map((t) => [t.at, t.name, t.state?.id])).toEqual([["kit/item/data.3", "Akron", "new"], ["kit/item/data.1", "Buffalo", undefined]]);
  });
  it("an idea can come from a row, and says so", async () => {
    await done("idea", { name: "Win back Cy", says: "Offer the first month free.", who: "People who left", pays: "They paid before", wrong_if: "Nobody answers" }, "kit/item/customers.3");
    const i = (await look({ at: "kit", kind: "idea" })).groups[0]?.things[0];
    expect(i?.name).toBe("Win back Cy");
    expect((await look({ at: i?.at ?? "" })).thing?.links?.map((l) => l.to)).toContain("kit/item/customers.3");
  });
  it("taken out it's gone from every list, and put back whole", async () => {
    await done("take-out", {}, "kit/source/once");
    expect((await look({ at: "kit", kind: "source" })).groups[0]?.things.map((t) => t.at)).not.toContain("kit/source/once");
    await done("put-back", { source: "once" });
    expect((await look({ at: "kit", kind: "item", where: [{ field: "from", is: "once" }] })).groups[0]?.total).toBe(3);
  });
  it("whoever may not see people sees none of it", async () => {
    const blind = as("Codex", []);
    expect((await look({ at: "kit", kind: "item" }, blind)).groups[0]?.total ?? 0).toBe(0);
    await expect(look({ at: "kit/item/customers.1" }, blind)).rejects.toThrow();
  });
  it("refuses both, neither, and what it can't read, in words", async () => {
    for (const input of [{}, { url: "https://a.example", text: "x" }, { url: "file:///etc/passwd" }]) expect((await say("import", input)).was).toBe("refused");
    expect(await say("import", { url: "https://gone.example/x" })).toMatchObject({ was: "refused", says: "gone.example couldn't be read: the page isn't there." });
  });
  it("a link that comes back nearly empty doesn't lose what was there", async () => {
    const by = { name: "Ann", is: "person" as const };
    const of = (n: number) => ({ shape: "table" as const, name: "Many", fields: [], of: n, items: Array.from({ length: n }, (_, i) => ({ n: i + 1, name: `r${i}${n}`, text: `r${i}${n}`, values: {} })) });
    const o = { url: "https://many.example/", by, day: "2026-12-29" };
    const { source } = await gtm.brought.keep("kit", of(40), o);
    await expect(gtm.brought.keep("kit", of(1), o)).rejects.toThrow(/1 of the 40/);
    expect((await gtm.brought.read("kit", source.id))?.items).toHaveLength(40);
    expect((await gtm.brought.keep("kit", of(30), o)).fresh).toBe(30);
    await gtm.brought.away("kit", source.id, true);
  });
  it("two the same keep their own numbers when read again", () => {
    const i = (n: number, name: string) => ({ n, name, text: name, values: {} });
    expect(again({ items: [i(1, "a"), i(2, "a")], last: 2 }, { shape: "table", name: "x", fields: [], of: 3, items: [i(1, "b"), i(2, "a"), i(3, "a")] })).toMatchObject({ last: 3, fresh: 1, gone: 0, items: [{ n: 3, fresh: true }, { n: 1 }, { n: 2 }] });
  });
});

describe("what a surface says of itself", () => {
  const today = "2026-12-29";
  const thing = (o: Partial<Told>): Told => ({ at: `kit/x/${o.name ?? "a"}`, kind: "work", name: "a", says: "", ...o });
  const run: Surface = { id: "r", shows: "run", name: "Agents", look: { kind: "work" } };
  const fin = { id: "done", label: "Done", tone: "good" };
  it("finished work folds itself, and a failure keeps it open", () => {
    const done = briefOf(run, [thing({ state: fin, values: [{ id: "cost", label: "Cost", value: 0.42, unit: "$" }] })], 1, today);
    expect(done.says).toBe("1 finished. $0.42 spent.");
    expect(foldsOf(run, done)).toBe(true);
    const bad = { id: "failed", label: "Failed", tone: "bad" };
    const b = briefOf(run, [thing({ state: bad, name: "Page", day: today })], 1, today);
    expect([b.must, foldsOf(run, b)]).toEqual([[{ why: "failed", says: "Page: failed", at: "kit/x/Page" }], false]);
    expect(foldsOf(run, briefOf(run, [thing({ state: bad, day: "2026-12-01" })], 1, today))).toBe(true);
  });
  it("what somebody chose wins", () => expect(foldsOf({ ...run, fold: false }, { says: "", must: [], quiet: true, working: [] })).toBe(false));
  it("a decision, a guess and a day that's coming are never lost", () => {
    const list: Surface = { id: "w", shows: "list", name: "Waiting", look: { kind: "waiting" } };
    expect(briefOf(list, [thing({ kind: "waiting", name: "Post to Reddit", waits: {} })], 1, today)).toMatchObject({ says: "1 thing waits on you.", quiet: false, must: [{ why: "yes", says: "Post to Reddit" }] });
    const m = briefOf({ id: "m", shows: "model", name: "N", model: { months: 1, inputs: [{ id: "a", name: "A", value: 2 }, { id: "b", name: "B", value: 3, from: "Stripe" }], outputs: [{ id: "x", name: "Revenue", is: "a * b", unit: "$" }], goal: { out: "x", at: 10 } } }, [], 0, today);
    expect(m).toMatchObject({ says: "Revenue $6, short of the goal of $10.", must: [{ why: "unsure", says: "1 of its 2 numbers is a guess" }] });
    expect(briefOf({ id: "c", shows: "canvas", name: "C" }, [thing({ kind: "idea", name: "Launch", day: "2027-01-02" })], 1, today).must[0]?.why).toBe("due");
  });
  it("a business in one breath counts each thing once", () => {
    const w = thing({ name: "a", state: { id: "running", label: "On it", tone: "wait" } });
    const ask = thing({ name: "b", kind: "waiting", waits: {} });
    const of = (surface: Surface, things: Told[]) => ({ surface, brief: briefOf(surface, things, things.length, today) });
    expect(glanceOf([of(run, [w]), of({ ...run, id: "r2" }, [w, ask]), of({ id: "l", shows: "list", name: "L" }, [ask])]).says).toBe("1 agent working · 1 waits on you");
  });
});
