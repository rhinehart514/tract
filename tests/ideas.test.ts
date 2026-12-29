// From a goal to something being tried (src/env/ideas.ts): a business with no code, ideas agents bring,
// evidence Tract looks up itself, and the sum under each. What an agent says never counts by itself.

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { BOARD_SAYS, IDEAS_TOOLS, promptFor, TOOLS, type AgentRunner } from "../src/canvas/runner.ts";
import { enoughWords, IDEAS_SAYS, sumWords, wordsIn, workOut } from "../src/core/ideas.ts";
import type { AgentRequest } from "../src/core/types.ts";
import { checkEvidence } from "../src/env/ideas.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { heldTo } from "../src/mcp/two.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { isPublic, lookFor, postAt, readPublic, type Pages } from "../src/signal/quotes.ts";

const root = mkdtempSync(join(tmpdir(), "tract-ideas-"));
const PAGES: Record<string, string> = {
  "https://forum.example/oven": "<p>I lose <b>two hours</b> every Friday working out who ordered what.</p>".padEnd(400, " ") + "<p>and then I do it all again on Saturday, it's exhausting and nobody has built anything for a shop our size</p><p>We looked at a few and gave up on all of them in the end, honestly.</p>",
  "https://rival.example/prices": "<p>Plans start at $49 a month for one shop.</p><p>Everything a bakery needs to take orders online, with pickup times and a printed list each morning. Cancel whenever you like, no questions asked at all.</p>",
};
const opened: string[] = [];
let down = false;
const web: Pages = {
  async page(url) {
    opened.push(url);
    if (down || !PAGES[url]) throw new Error("the site answered 503");
    return PAGES[url];
  },
  post: async () => "That Hacker News item couldn't be read just now.",
};
let gtm: Gtm;
let env: Env;
let person: Speaker;
let key: CryptoKey;
let B = "";
const ran: AgentRequest[] = [];
const runner = { name: "Claude", run: async (r: AgentRequest) => void ran.push(r), stop: () => undefined } as unknown as AgentRunner;
const agent: Speaker = { key: "mcp:Codex", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };

const say = async (from: Speaker, act: string, input: Record<string, unknown> = {}, on?: string, space = B): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space, is: "want", act, input, ...(on ? { on } : {}) }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const yes = async (r: Receipt): Promise<Receipt> => {
  if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
  const a = { to: r.at, yes: true, digest: r.digest };
  const [got] = await env.say([{ id: newId(), space: r.at.split("/")[0], is: "answer", ...a, signed: await signAnswer(key, a) }], person);
  if (!got) throw new Error("no receipt");
  return got;
};
const all = async (kind: string, at = B): Promise<Thing[]> => (await env.look({ at, kind }, person)).groups[0]?.things ?? [];
const named = async (kind: string, name: string): Promise<Thing> => {
  const t = (await all(kind)).find((x) => x.name.includes(name));
  if (!t) throw new Error(`no ${kind} called ${name}`);
  return t;
};
const value = (t: Thing, id: string) => t.values?.find((v) => v.id === id)?.value;
const IDEA = { name: "Friday order sheet", says: "One list of who ordered what, made from the messages a bakery already gets.", who: "Bakeries with one shop that take orders by text", pays: "They lose two hours every Friday doing it by hand", price: "$20 a month", wrong_if: "Five bakeries in a row say the paper list is fine" };

beforeAll(async () => {
  process.env.TRACT_FOLDER = join(root, "businesses");
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]), { quotes: web });
  env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  key = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
});
afterAll(async () => {
  delete process.env.TRACT_FOLDER;
  await gtm.close();
  rmSync(root, { recursive: true, force: true });
});

describe("a business starts from words", () => {
  it("waits for a person's yes, then has a folder, a place and its goal", async () => {
    const r = await say(agent, "start", { name: "Bakery thing", goal: "Find something small bakeries would pay for" }, undefined, "~");
    expect(await gtm.truth.list()).toEqual([]);
    expect(await yes(r)).toMatchObject({ was: "done", says: "“Bakery thing” is started: bakery-thing." });
    B = "bakery-thing";
    expect(existsSync(join(root, "businesses", B, `${B}.tract`))).toBe(true);
    expect((await all("goal")).map((g) => [g.name, g.says])).toEqual([["Find something small bakeries would pay for", "No ideas yet."]]);
    expect((await env.look({ at: B }, person)).thing?.says).toBe("Working out: Find something small bakeries would pay for");
  });
  it("has nothing to predict until it says something about itself", async () => {
    expect((await gtm.waiting(B)).filter((i) => i.kind === "bet")).toEqual([]);
  });
  it("never takes the place of one that's there", async () => {
    expect(await yes(await say(person, "start", { name: "Bakery thing" }, undefined, "~"))).toMatchObject({ says: "“Bakery thing” is started: bakery-thing-2." });
    expect((await gtm.truth.list()).map((p) => p.id)).toEqual(["bakery-thing", "bakery-thing-2"]);
    expect((await all("goal", "bakery-thing-2")).length).toBe(0);
  });
  it("isn't asked for inside a product, or by a key for only some", async () => {
    expect(await say(person, "start", { name: "x" })).toMatchObject({ was: "refused", code: "invalid" });
    expect(await say({ ...agent, speaks: [B] }, "start", { name: "x" }, undefined, "~")).toMatchObject({ was: "refused" });
  });
});

describe("ideas are brought by anyone, and count for what's behind them", () => {
  it("starts an agent on a goal only after a yes, told where to put what it finds", async () => {
    const [goal] = await all("goal");
    const r = await say(agent, "explore", { looking: "Not delivery" }, goal?.at);
    expect(r.was).toBe("waiting");
    expect(ran).toEqual([]);
    await yes(r);
    expect(ran[0]?.instruction).toContain(goal?.at);
    expect(ran[0]?.instruction).toContain("Not delivery");
    expect((await all("goal"))[0]?.state?.id).toBe("working");
    // The run is told only what this is, and has the two tools it needs.
    const told = promptFor(ran[0] as AgentRequest, [], []);
    expect(told).not.toContain("propose_architecture");
    expect(IDEAS_TOOLS).toEqual(["look", "say"]);
    // A run about the board has say too, held to asking for a code change: nothing that reaches a person.
    expect(TOOLS).toContain("say");
    expect(BOARD_SAYS).toEqual(["code", "build-ask"]);
    const board = BOARD_SAYS.join(",");
    for (const s of [{ is: "want", act: "idea" }, { is: "want", act: "publish" }, { is: "want", act: "mark-sent" }, { is: "want", act: "confirm" }, { is: "want", act: "turn-on" }, { is: "did" }, { is: "saw" }, { is: "answer" }]) expect(heldTo(board, s)).toBe(false);
    const held = IDEAS_SAYS.join(",");
    expect(IDEAS_SAYS.every((act) => heldTo(held, { is: "want", act }))).toBe(true);
    for (const s of [{ is: "want", act: "result" }, { is: "want", act: "put-away" }, { is: "saw" }, { is: "did" }, { is: "think" }, { is: "unsay" }]) expect(heldTo(held, s)).toBe(false);
    expect(heldTo(undefined, { is: "did" })).toBe(true);
  });
  it("keeps an idea as a guess until Tract finds the words on the page", async () => {
    const [goal] = await all("goal");
    expect((await say(agent, "idea", IDEA, goal?.at)).was).toBe("done");
    expect((await named("idea", "Friday")).state?.id).toBe("guess");
    const at = (await named("idea", "Friday")).at;
    await say(agent, "evidence", { way: "for", says: "It takes one baker two hours a week", words: "I lose two hours every Friday … who ordered what", url: "https://forum.example/oven" }, at);
    await say(agent, "evidence", { way: "for", says: "Everyone wants it", words: "every bakery in town would buy this", url: "https://forum.example/oven" }, at);
    await say(agent, "evidence", { way: "against", says: "Someone sells it already", words: "Plans start at $49 a month", url: "https://rival.example/prices" }, at);
    expect((await named("idea", "Friday")).state?.id).toBe("guess");
    expect((await env.look({ at }, person)).groups.find((g) => g.kind === "evidence")?.things.map((e) => e.state?.id)).toEqual(["unchecked", "unchecked", "unchecked"]);
    expect(await checkEvidence(gtm)).toBe(3);
    const x = await named("idea", "Friday");
    expect(x.state?.label).toBe("1 for, 1 against");
    expect([value(x, "for"), value(x, "against")]).toEqual([1, 1]);
    expect((await env.look({ at }, person)).groups.find((g) => g.kind === "evidence")?.things.map((e) => e.state?.id).sort()).toEqual(["against", "for", "missing"]);
    // Looked at once: not again for the same words.
    expect(await checkEvidence(gtm)).toBe(0);
  });
  it("says it doesn't know when a page can't be opened, and tries again another day, three times", async () => {
    const at = (await named("idea", "Friday")).at;
    down = true;
    await say(agent, "evidence", { way: "for", says: "More of them", words: "nobody has built anything for a shop our size", url: "https://forum.example/oven" }, at);
    await checkEvidence(gtm);
    expect((await named("evidence", "More of them")).state?.id).toBe("unread");
    expect(value(await named("idea", "Friday"), "for")).toBe(1);
    expect(await checkEvidence(gtm)).toBe(0);
    down = false;
    const day = 25 * 3_600_000;
    expect(await checkEvidence(gtm, Date.now() + day)).toBe(1);
    expect((await named("evidence", "More of them")).state?.id).toBe("for");
    // The same page twice is one page.
    expect(value(await named("idea", "Friday"), "for")).toBe(1);
  });
  it("doesn't take the same idea or the same words twice, or evidence on nothing", async () => {
    const x = await named("idea", "Friday");
    expect(await say(agent, "idea", { ...IDEA, name: "friday ORDER sheet!" })).toMatchObject({ was: "refused", says: expect.stringContaining(x.at) as string });
    expect((await say(agent, "evidence", { way: "against", says: "Again", words: "plans start at $49 a month", url: "https://rival.example/prices" }, x.at)).was).toBe("refused");
    expect((await say(agent, "evidence", { way: "for", says: "x", words: "one two three four", url: "https://a.example" }, B)).was).toBe("refused");
    expect((await say(agent, "evidence", { way: "for", says: "x", words: "it is", url: "https://a.example" }, x.at)).was).toBe("refused");
    expect((await say(agent, "evidence", { way: "for", says: "x", words: "one two three four", url: "file:///etc/passwd" }, x.at)).was).toBe("refused");
  });
  it("counts the business's own records apart from other people's pages, and only the words that are there", async () => {
    await say(person, "import", { name: "searches.csv", text: "Query,Clicks,Impressions\nbakery order list,9,683\ncake order form,2,37\nbread subscription,0,80" });
    const src = (await all("source"))[0]?.at ?? "";
    const row = (await all("item"))[0]?.at ?? "";
    await say(agent, "idea", { ...IDEA, name: "Order list page" });
    const at = (await named("idea", "Order list page")).at;
    expect((await say(agent, "evidence", { way: "for", says: "People search for it", words: "Query: bakery order list Clicks: 9", record: row }, at))).toMatchObject({ was: "done" });
    // Nothing leaves this computer to check it.
    const before = opened.length;
    expect(await checkEvidence(gtm)).toBe(0);
    expect(opened.length).toBe(before);
    const x = await named("idea", "Order list page");
    expect(x.state).toMatchObject({ id: "backed", label: "1 of your records for" });
    expect([value(x, "for"), value(x, "own-for")]).toEqual([0, 1]);
    const e = await named("evidence", "People search for it");
    expect([e.state?.id, value(e, "site"), e.links?.some((l) => l.to === row)]).toEqual(["for", "searches.csv", true]);
    // A key that can't see people can't read the quote, here or where it was said.
    const blind = { ...agent, key: "mcp:Blind", people: [] };
    for (const q of [{ at: B, kind: "evidence" }, { at: B, kind: "said" }, { at }]) expect(JSON.stringify(await env.look(q, blind))).not.toContain("bakery order list Clicks");
    expect(JSON.stringify(await env.look({ at: B, kind: "said" }, blind))).not.toContain("cake order form");
    // Words that aren't in it, a record that isn't there, both kinds of place, or a key that can't see it.
    expect(await say(agent, "evidence", { way: "for", says: "x", words: "ten thousand people a day", record: src }, at)).toMatchObject({ was: "refused" });
    expect(await say(agent, "evidence", { way: "for", says: "x", words: "bakery order list 9", record: `${B}/source/nothing` }, at)).toMatchObject({ was: "refused" });
    expect(await say(agent, "evidence", { way: "for", says: "x", words: "bakery order list 9", record: src, url: "https://a.example" }, at)).toMatchObject({ was: "refused" });
    expect(await say({ ...agent, people: [] }, "evidence", { way: "for", says: "x", words: "Query: cake order form Clicks: 2", record: src }, at)).toMatchObject({ was: "refused" });
    // Taken out, it stops counting.
    expect((await say(person, "take-out", {}, src)).was).toBe("done");
    expect((await named("idea", "Order list page")).state?.id).toBe("guess");
  });
  it("shows the sum with whose guesses they are, and the last ones stand", async () => {
    const at = (await named("idea", "Friday")).at;
    await say(agent, "assume", { people: 100, buy: 5, price: 20, cost: 50, because: "All guesses" }, at);
    await say(person, "assume", { people: 200, buy: 5, price: 20, cost: 50 }, at);
    const x = await named("idea", "Friday");
    expect(value(x, "left")).toBe(150);
    expect(value(x, "because")).toBe("You didn't say");
  });
});

describe("what's done with one", () => {
  it("is put away with why by a yes, stays findable, and comes back", async () => {
    await say(agent, "idea", { ...IDEA, name: "Flour club" });
    const at = (await named("idea", "Flour club")).at;
    await yes(await say(agent, "put-away", { why: "Nobody asked for it" }, at));
    const x = await named("idea", "Flour club");
    expect(x.state?.id).toBe("away");
    expect(x.more?.[0]).toContain("Nobody asked for it");
    expect((await all("idea")).at(-1)?.at).toBe(at);
    expect(await say(agent, "idea", { ...IDEA, name: "Flour club" })).toMatchObject({ was: "refused", says: expect.stringContaining("Nobody asked for it") as string });
    await yes(await say(person, "bring-back", {}, at));
    expect((await named("idea", "Flour club")).state?.id).toBe("guess");
  });
  it("becomes a version with its buyer, promise and price, once, and is free again when that's dropped", async () => {
    const at = (await named("idea", "Friday")).at;
    await yes(await say(person, "try", { find: "bakery owner tired of order lists" }, at));
    const x = await named("idea", "Friday");
    expect(x.state?.id).toBe("tried");
    const to = x.links?.find((l) => l.as === "being tried as")?.to ?? "";
    expect((await env.look({ at: to }, person)).thing?.name).toBe("Friday order sheet");
    const offer = (await gtm.branches(B)).find((b) => !b.main);
    expect(JSON.stringify(offer)).toContain("$20 a month");
    expect((await say(person, "try", { find: "bakery owner tired of order lists" }, at)).was).toBe("refused");
    await yes(await say(person, "drop-version", {}, to));
    expect((await named("idea", "Friday")).state?.id).toBe("backed");
  });
  it("carries its goal when another grows from it", async () => {
    const from = await named("idea", "Friday");
    await say(agent, "idea", { ...IDEA, name: "Order sheet for florists" }, from.at);
    expect((await named("idea", "florists")).links?.map((l) => l.as)).toEqual(["for", "grew from"]);
  });
});

describe("the sum", () => {
  it("is worked out plainly, and says when it can't work", () => {
    expect(workOut({ people: 1000, buy: 2, price: 30, cost: 300 })).toEqual({ buyers: 20, left: 300, even: 1 });
    expect(workOut({ people: 10, buy: 100, price: 1, cost: 100 }).even).toBeNull();
    expect(workOut({ people: 0, buy: 0, price: 0, cost: 0 })).toEqual({ buyers: 0, left: 0, even: 0 });
    expect(sumWords({ people: 10, buy: 50, price: 1, cost: 100 })).toContain("-$95 left");
  });
});

describe("whether the words are there", () => {
  it("reads past marks, case and curly quotes, and never past words", () => {
    expect(wordsIn("It’s “too much” work,\n honestly", "it's too much WORK honestly")).toBe(true);
    expect(wordsIn("we pay $49 a month", "we pay $4")).toBe(false);
    expect(wordsIn("one two three four", "three … one")).toBe(false);
    expect(wordsIn("anything", "…")).toBe(false);
    expect(enoughWords("it is so")).toBe(false);
  });
  it("finds words a page draws later, and doesn't call an empty shell a no", async () => {
    const page = (html: string): Pages => ({ page: async () => html, post: async () => "" });
    expect((await lookFor(page(`<div id="root"></div><script>{"t":"we\\u2019d pay\\nfor that today"}</script>`), "https://a.example", "we'd pay for that today")).state).toBe("found");
    expect((await lookFor(page(`<div id="root"></div>`), "https://a.example", "we would pay for that")).state).toBe("unread");
  });
  it("reads a post only at the site it's on, not from an address carried inside another", async () => {
    for (const u of ["https://a.example/?next=https://news.ycombinator.com/item?id=1", "https://a.example/reddit.com/r/x/comments/1", "https://notreddit.com/r/x", "https://a.example/#github.com/a/b/issues/1", "https://a.example/bsky.app/profile/a/post/1", "https://news.ycombinator.com/newest"]) expect(postAt(u)).toBeNull();
    expect(postAt("https://news.ycombinator.com/item?id=12&x=https://reddit.com/")).toBe("https://news.ycombinator.com/item?id=12");
    expect(postAt("https://old.reddit.com/r/x/comments/abc/t/?utm=1")).toBe("https://old.reddit.com/r/x/comments/abc/t/");
    expect(postAt("https://github.com/a/b/issues/3#issuecomment-1")).toBe("https://github.com/a/b/issues/3");
    const web: Pages = { page: async () => `<p>${"Nothing like it here. ".repeat(20)}</p>`, post: async () => "we'd pay for that today" };
    expect((await lookFor(web, "https://a.example/?next=https://news.ycombinator.com/item?id=1", "we'd pay for that today")).state).toBe("missing");
  });
  it("never opens this computer or the network it's on", async () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "fd00::1", "0.0.0.0", "nonsense"]) expect(isPublic(a), a).toBe(false);
    for (const a of ["1.1.1.1", "2606:4700::1111"]) expect(isPublic(a), a).toBe(true);
    for (const u of ["http://127.0.0.1:4317/", "http://localhost:4317/", "http://[::1]/", "http://2130706433/", "http://0x7f.1/"]) await expect(readPublic(u), u).rejects.toThrow("public web");
  });
});
