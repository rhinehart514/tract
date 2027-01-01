// What's been looked into is one answer between every agent (docs/adr/0058): a question is given to one
// of them, the rest are told what's known, and an answer stops holding when it's old or its source changed.

import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { markOf, near } from "../src/core/research.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { buildTwo } from "../src/mcp/two.ts";
import { newId } from "../src/protocol/client.ts";
import type { Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

const P = "kitshop";
const agent = (name: string): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null });
const [claude, codex] = [agent("Claude Code"), agent("Codex")];
type Out = { content: { text: string }[]; isError?: boolean };
let gtm: Gtm;
let env: Env;
let dir: string;
const say = async (from: Speaker, s: Record<string, unknown>): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space: P, ...s }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const want = (from: Speaker, act: string, input: Record<string, unknown>, more: Record<string, unknown> = {}) => say(from, { is: "want", act, input, ...more });
const says = (r: Receipt): string => ("says" in r ? (r.says ?? "") : "");
const all = async (kind = "research"): Promise<Thing[]> => (await env.look({ at: P, kind }, claude)).groups[0]?.things ?? [];
const stands = async (): Promise<string> => (await env.look({ at: P, kind: "stands" }, claude)).groups[0]?.things[0]?.more?.join("\n") ?? "";
const over = (name: "say" | "look" = "say") => {
  const tools = (buildTwo(gtm, { cwd: dir }) as unknown as { _registeredTools: Record<string, { handler: (a: unknown, extra: unknown) => Promise<Out>; inputSchema: { parse(v: unknown): unknown } }> })._registeredTools;
  return async (a: unknown): Promise<string> => (await tools[name]?.handler(tools[name].inputSchema.parse(a), {}))?.content[0]?.text ?? "";
};

beforeEach(async () => {
  ({ dir } = kitshop());
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  env = createEnv(gtm);
});
afterEach(async () => {
  await gtm.store.close?.();
  rmSync(dir, { recursive: true, force: true });
});

describe("the same question", () => {
  it("is the same in any order, number, case or small words, and not when it asks something else", () => {
    const same = ["How much do rivals charge for swaps?", "what rivals charge for swaps, how much", "RIVALS CHARGE SWAPS MUCH", "how much does a rival charge for a swap", "Much the rival's charge for swap"];
    expect(new Set(same.map(markOf)).size).toBe(1);
    for (const other of ["How much do rivals charge for refunds?", "Which rivals charge for swaps at night?"]) expect(markOf(other)).not.toBe(markOf(same[0] ?? ""));
    expect(near(markOf("rivals charge for swaps monthly"), markOf("what rivals charge for swaps"))).toBe(true);
    expect(near(markOf("rivals"), markOf("swaps"))).toBe(false);
  });
});

// Each of these was refused in a real run on 31 December 2026, and cost its agent a turn or more.
describe("said the way agents say it", () => {
  const asks = [
    { act: "look-into", ask: ["standup waste", "daily standup"] },
    { act: "look-into", input: { ask: "standup waste" } },
    { act: "look-into", input: { searches: ["standup waste", "standups pointless"] } },
    { act: "look-into", for: "comments where somebody says standups waste their time", input: { ask: ["standup waste"] } },
    { act: "look-into", on: "posts search on standup words, nobody saved yet", input: { questions: ["standup waste"] } },
  ];
  const finds = [
    { rows: ["standup waste: 6 buyers", "standups pointless: nobody new"] },
    { for: "standup waste", found: ["standup waste: 6 buyers"] },
    { rows: [{ ask: "standup waste", found: "6 buyers" }] },
    { rows: [{ search: "standup waste", result: "6 buyers", came: 6, from: "https://example.com/1" }] },
    { ask: "standup waste", says: "6 buyers" },
  ];
  it.each(asks)("taking it: %j", async (s) => {
    expect(await say(claude, { is: "want", ...s })).toMatchObject({ was: "done" });
    expect((await all()).map((t) => t.name)).toContain("standup waste");
  });
  it.each(finds)("answering it: %j", async (input) => {
    expect(await want(claude, "found-out", input)).toMatchObject({ was: "done" });
    expect((await all()).find((t) => t.name === "standup waste")).toMatchObject({ says: expect.stringContaining("6 buyers") as string });
  });
  it("over MCP, words where an address goes don't lose it", async () => {
    const tell = over();
    expect(await tell({ say: [{ id: "a1", is: "want", act: "look-into", on: "Hacker News buyer search", input: { ask: ["standup waste"] } }] })).not.toContain("Refused");
    expect(await tell({ say: [{ id: "a2", is: "did", day: "2026-12-31", says: "Searched ten ways", for: "30 buyers with comment ids" }] })).toContain("Kept");
  });
  it("one that still can't be read is shown what it takes", async () => {
    expect(says(await want(claude, "found-out", { rows: ["saved eight"] }))).toContain('{"rows":[{"ask":"…","says":"…"}]}');
    expect(await want(claude, "found-out", { rows: [{ ask: "standup waste", says: "6", colour: "red" }] })).toMatchObject({ was: "refused" });
  });
});

describe("looking into something", () => {
  it("gives each question to one of two agents reaching at once, even under one name", async () => {
    const [a, b] = await Promise.all([want(claude, "look-into", { ask: ["site:reddit.com shift swap", "what rivals charge"] }), want(claude, "look-into", { ask: ["shift swap site:reddit.com", "who pays for it now"] })]);
    const both = [says(a), says(b)];
    expect(both.filter((x) => /Yours to look into: [^\n]*reddit/.test(x))).toHaveLength(1);
    expect(both.filter((x) => /reddit[^\n]*is on it/.test(x))).toHaveLength(1);
    expect(both[1]).toMatch(/Yours to look into: [^\n]*who pays for it now/);
  });
  it("tells the next one what's known, nothing there included, and counts what that saved", async () => {
    await want(claude, "look-into", { ask: ["what rivals charge", "shift swap forum"], decides: "our price" });
    await want(claude, "found-out", { rows: [{ ask: "what rivals charge", says: "$2 to $4 a person a month.", from: ["https://rival.example/pricing"], left: "What they charge chains" }, { ask: "shift swap forum", says: "No threads in the last year.", came: 0 }] });
    const r = says(await want(codex, "look-into", { ask: ["what do rivals charge?", "shift swap forums"] }));
    expect(r).toContain("None of these needs looking into again.");
    expect(r).toContain("$2 to $4");
    expect(r).toContain("Still not known: What they charge chains");
    expect(r).toContain("Nothing there.");
    const t = await stands();
    expect(t).toContain("Known already: nobody has to look again (2)");
    expect((await all()).find((x) => x.name.includes("rivals"))?.values?.find((v) => v.id === "saved")?.value).toBe(1);
  });
  it("shows what's asked and not answered, and who's on what", async () => {
    await want(claude, "look-into", { ask: ["who buys for a chain"] });
    expect(await stands()).toContain("Being looked into now: leave these to whoever has them (1)");
    expect((await all())[0]?.state?.id).toBe("held");
  });
  it("is asked again once a file it was read from changes", async () => {
    mkdirSync(join(dir, "src"), { recursive: true });
    const f = join(dir, "src/pay.ts");
    writeFileSync(f, "export const PRICE = 24;");
    utimesSync(f, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
    expect(await want(claude, "found-out", { rows: [{ ask: "where the price is set", says: "In one constant.", from: ["src/pay.ts"] }] })).toMatchObject({ was: "done" });
    expect((await all())[0]?.state?.id).toBe("known");
    utimesSync(f, new Date(Date.now() + 5000), new Date(Date.now() + 5000));
    // What changes later than now hasn't happened yet; what changed since the answer has.
    expect((await all())[0]?.state?.id).toBe("known");
    rmSync(f);
    utimesSync(dir, new Date(), new Date());
    await new Promise((r) => setTimeout(r, 2100));
    expect((await all())[0]?.state?.id).toBe("changed");
    expect(says(await want(codex, "look-into", { ask: ["where the price is set"] }))).toMatch(/Yours to look into: .*out of date/);
  });
  it("keeps where it was read, however that is said", async () => {
    for (const from of ["62503", "source 62503", "the trade report, p. 4", "Measured 2026-09-21", "https://x.test/a.b"]) expect(await want(claude, "found-out", { rows: [{ ask: `read in ${from}`, says: "x", from }] }), from).toMatchObject({ was: "done" });
    expect((await all()).flatMap((t) => t.more ?? []).join()).toContain("Read from: 62503");
    for (const from of ["src/gone.ts", "gone.md", "my gone notes.md"]) expect(await want(claude, "found-out", { rows: [{ ask: `read in ${from}`, says: "x", from }] }), from).toMatchObject({ was: "refused" });
  });
  it("refuses a file that isn't there, and an address", async () => {
    expect(await want(claude, "found-out", { rows: [{ ask: "how pay works", says: "x", from: ["../../etc/passwd"] }] })).toMatchObject({ was: "refused" });
    expect(await want(claude, "found-out", { rows: [{ ask: "who runs it", says: "dee@shop.test does" }] })).toMatchObject({ was: "refused" });
  });
  it("is found by what it's about, however that's said, when too much is known to show", async () => {
    const counted = "It was counted. ".repeat(15);
    for (const about of ["one toy store pays", "bakeries pay"]) await want(claude, "found-out", { rows: Array.from({ length: 40 }, (_, i) => ({ ask: `what ${about} for thing ${i}`, says: `$${i} a month. ${counted}` })) });
    expect(await stands()).toMatch(/And \d+ more: look at kind "research" with `text`/);
    const total = async (text: string) => (await env.look({ at: P, kind: "research", text }, claude)).groups[0]?.total ?? 0;
    for (const text of ["toy store", "toy stores", "Toy Stores", "stores toy", "bakery", "bakeries", "Bakery pay"]) expect(await total(text), text).toBe(40);
    expect(await total("florists")).toBe(0);
    // "Fact" is the first word an agent tries for anything known.
    const look = over("look");
    expect(await look({ at: P, kind: "fact", text: "toy stores" })).toMatch(/only what the product says of itself[^]*toy store pays for thing 7[^]*\$7 a month/);
    expect(await look({ kind: "fact" })).toContain("80 so far");
    expect(await look({})).toContain("kind \"research\" with `text`");
  });
  it("keeps what was said before when the answer changes", async () => {
    await want(claude, "found-out", { rows: [{ ask: "what rivals charge", says: "$2." }] });
    await want(codex, "found-out", { rows: [{ ask: "what rivals charge", says: "$5 now." }] });
    const [q] = await all();
    expect(q?.says).toBe("$5 now.");
    expect(q?.more?.join()).toContain("$2.");
  });
});

describe("a person who turns out not to count", () => {
  const found = (who: string) => say(claude, { is: "saw", from: "Hacker News", words: { text: `${who} asked for a way to swap shifts today`, url: `https://news.ycombinator.com/item?id=${who.length}`, who } });
  it("is ruled out by their handle, stays out when found again, and can be counted again", async () => {
    await found("swapper");
    expect(await want(codex, "rule-out", { why: "Sells a rival" }, { on: `${P}/person/swapper` })).toMatchObject({ was: "done" });
    expect(await stands()).toMatch(/Ruled out: don't bring them up again \(1\)[^]*Sells a rival/);
    expect(says(await found("swapper"))).toContain("was ruled out by Codex: Sells a rival");
    expect((await all("person"))[0]?.state?.id).toBe("ruled-out");
    expect(await want(claude, "rule-in", {}, { on: `${P}/person/swapper` })).toMatchObject({ was: "done" });
    expect((await all("person"))[0]?.state?.id).not.toBe("ruled-out");
  });
  it("is the person's to judge when they wrote them down", async () => {
    await say({ ...claude, key: "9", who: { name: "You", is: "person" } }, { is: "saw", from: "a call", words: { text: "I would pay for shift swaps tomorrow", url: "https://a.example/x", who: "Dana" } });
    expect(await want(codex, "rule-out", { why: "no" }, { on: `${P}/person/Dana` })).toMatchObject({ was: "refused" });
  });
});

describe("agents side by side", () => {
  it("lose nothing when they make up the same id, and keep nothing twice", async () => {
    const send = over();
    const one = { id: "h1", is: "did", says: "Put up a sign", day: "2026-01-02" };
    expect(await send({ say: [one] })).toMatch(/^Kept/);
    expect(await send({ say: [{ ...one, says: "Rang a shop" }] })).toMatch(/^Kept/);
    expect(await send({ say: [{ ...one, says: "Rang a shop" }] })).toMatch(/^Already here/);
  });
  it("may say the business once for all of it", async () => {
    expect(await over()({ space: P, say: [{ id: newId(), is: "did", says: "Put up a sign", day: "2026-01-02" }] })).toMatch(/^Kept \[kitshop/);
  });
});
