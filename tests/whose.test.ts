// One record a person, however an agent kept them, always with who said it and where; and nothing said
// alongside a mistake is lost.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { createGtm, type Gtm } from "../src/app.ts";
import { localDay, shortDay } from "../src/core/dates.ts";
import { nameOf, someonesOf, type Saying } from "../src/core/whose.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { buildTwo } from "../src/mcp/two.ts";
import { newId } from "../src/protocol/client.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

const P = "kitshop";
const HN = (n: number) => `https://news.ycombinator.com/item?id=${n}`;
const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
const saying = (o: Partial<Saying>): Saying => ({ at: `p/said/${Math.random()}`, who: "dana", url: HN(1), from: "HN", words: "Cron died and nobody knew", note: "", day: "2026-12-01", entity: null, ...o });

describe("who is one person", () => {
  const n = (...s: Partial<Saying>[]) => someonesOf(s.map(saying)).length;
  it("reads a name the ways agents write it", () => {
    for (const w of ["dana", "@dana", "u/dana", "/u/dana", " dana ", "dana (HN, 2026-02-24)"]) expect(nameOf(w)).toBe("dana");
  });
  it("joins a handle on one site, and nothing it isn't sure of", () => {
    expect(n({}, { who: "@Dana", url: HN(2), from: "Hacker News" })).toBe(1);
    expect(n({}, { url: "https://www.reddit.com/r/x/1" })).toBe(2);
    expect(n({ url: "https://twitter.com/dana/status/1" }, { url: "https://x.com/dana/status/2" })).toBe(1);
    // Two people can share a display name.
    expect(n({ who: "Dana Lee", url: "https://linkedin.com/a" }, { who: "Dana Lee", url: "https://linkedin.com/b" })).toBe(2);
    expect(n({ who: "Rosa", url: null, from: "Stripe" }, { who: "Rosa", url: null, from: "texts" })).toBe(2);
    // Two people on one page stay two.
    expect(n({}, { who: "lee" })).toBe(2);
  });
  it("counts the same words once and keeps the fuller of them", () => {
    const [p] = someonesOf([saying({}), saying({ words: "Cron died and nobody knew. For a week!" }), saying({ url: HN(2), words: "Another one" })]);
    expect(p?.sayings.map((s) => s.words)).toEqual(["Cron died and nobody knew. For a week!", "Another one"]);
    expect(p?.all.length).toBe(3);
  });
});

describe("a person kept any way", () => {
  let gtm: Gtm;
  let env: Env;
  let dir: string;
  beforeAll(async () => {
    ({ dir } = kitshop());
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
    await gtm.truth.register(dir);
    env = createEnv(gtm);
  });
  afterAll(async () => {
    await gtm.store.close?.();
    rmSync(dir, { recursive: true, force: true });
  });
  const say = async (s: object) => (await env.say([{ id: newId(), space: P, ...s }], agent))[0];
  const people = async (from = agent) => (await env.look({ at: P, kind: "person" }, from)).groups[0]?.things ?? [];
  type Out = { content: { text: string }[]; isError?: boolean };
  const tool = async (name: string, a: unknown) => { const t = (buildTwo(gtm, { cwd: dir }) as unknown as { _registeredTools: Record<string, { handler: (a: unknown, x: unknown) => Promise<Out>; inputSchema: { parse(v: unknown): unknown } }> })._registeredTools[name]; return (await t?.handler(t.inputSchema.parse(a), {}))?.content[0]?.text ?? ""; };

  it("is one record, whole, with every source", async () => {
    const long = `My backup cron jobs "succeed" and write empty files. ${"It went on for weeks. ".repeat(8)}The end.`;
    const first = await say({ is: "saw", from: "Hacker News", words: { text: long, url: HN(10), who: "pearl", note: "Runs their own servers" } });
    expect(first).toMatchObject({ was: "kept" });
    expect(first).not.toHaveProperty("says");
    const before = (await people()).find((t) => t.name === "pearl")?.at ?? "";
    expect(await say({ is: "saw", from: "hn", event: { sort: "complained", says: "Lost a night's data", who: "@pearl", url: HN(11) } })).toMatchObject({ was: "kept", says: expect.stringContaining("pearl was already here [kitshop/person/pearl]") as string });
    // The older way in, twice: one row in the store, and it takes in what was only said.
    for (const n of [12, 13]) await gtm.signal.addSignal({ product: P, kind: "person", title: "pearl again", evidence: `Words ${n}`, sourceUrl: HN(n), sourceName: "Hacker News", entity: { name: "pearl" } });
    const mine = (await people()).filter((t) => t.name === "pearl");
    expect(mine.length).toBe(1);
    const told = mine[0]?.more?.join("\n") ?? "";
    for (const part of [long, HN(10), "Runs their own servers", "Lost a night's data", HN(11), "Words 12", "Words 13"]) expect(told).toContain(part);
    // The address first given out still opens them.
    expect((await env.look({ at: before }, agent)).thing?.at).toBe(mine[0]?.at);
    expect(await say({ is: "saw", from: "HN", words: { text: long, url: HN(10), who: "pearl" } })).toMatchObject({ says: expect.stringContaining("still count once") as string });
  });

  it("keeps what they asked in ways that aren't a find", async () => {
    await gtm.signal.addSignal({ product: P, kind: "calendar", title: "Call", evidence: "Asked about price on a call", sourceName: "Calendar", sourceUrl: "https://news.ycombinator.com/item?id=15", entity: { name: "pearl" } });
    const told = (await people()).find((t) => t.name === "pearl")?.more?.join("\n") ?? "";
    expect(told.split("Asked about price on a call").length).toBe(2);
    expect(told.split("Words 12").length).toBe(2);
  });

  it("is told in full where things stand, once", async () => {
    const all = await tool("look", { at: P, kind: "stands" });
    expect(all.split("Runs their own servers").length).toBe(2);
    expect(all).toContain(HN(10));
  });

  it("keeps where words came from when nobody was named", async () => {
    await say({ is: "saw", from: "Hacker News comment by lone_wolf", words: { text: "Whiteboards are nonsense", url: HN(20) } });
    const all = await tool("look", { at: P, kind: "stands" });
    expect(all).toMatch(/Whiteboards are nonsense.*lone_wolf.*item\?id=20/);
  });

  it("shows the numbers that were read, not only how many", async () => {
    await say({ is: "saw", from: "Stripe export", numbers: [{ metric: "refunded (re_live_52)", day: localDay(), value: 30 }] });
    expect(await tool("look", { at: P, kind: "stands" })).toContain(`refunded (re_live_52) 30 (${shortDay(localDay())})`);
  });

  it("tells nobody's name or words to whoever may not see people", async () => {
    const blind = { ...agent, people: [] };
    expect(await people(blind)).toEqual([]);
    for (const kind of ["stands", "said", "signal"]) expect(JSON.stringify(await env.look({ at: P, kind }, blind))).not.toMatch(/pearl|empty files/);
    const r = (await env.say([{ id: newId(), space: P, is: "saw", from: "HN", words: { text: "More", url: HN(14), who: "pearl" } }], blind))[0];
    expect(r).toMatchObject({ was: "kept" });
    expect(JSON.stringify(r)).not.toContain("already here");
  });

  it("refuses one bad statement alone, with where it goes instead", async () => {
    const said = await tool("say", { say: [
      { is: "saw", id: "a1", from: "HN", words: { text: "One", url: HN(30), who: "ann" } },
      { is: "saw", id: "a2", from: "HN", words: { text: "Two", url: HN(31) }, about: "a buyer" },
      { is: "saw", id: "a3", from: "HN", words: { text: "Three", url: HN(32), about: "by bob, 2026" } },
      { is: "think", id: "a5", says: "x", about: 42 },
      { is: "want", id: "a6", act: ["work"], on: { a: 1 }, space: { b: 2 } },
      { is: "think", id: "a7", says: "x", about: "%E0%A4%A" },
      { is: "did", id: "a8", says: "Kept beside them", day: "2026-12-01" },
      { is: "answer", id: "a4", to: `${P}/said/1`, yes: true, digest: "x", signed: "x" },
    ] });
    const lines = said.split("\n");
    expect(lines.length).toBe(8);
    expect(lines[0]).toMatch(/^Kept/);
    expect(lines[1]).toMatch(/^Refused \(invalid\)/);
    expect(lines[2]).toMatch(/isn't an address.*`who`/);
    for (const i of [3, 4, 5, 7]) expect(lines[i], lines[i]).toMatch(/^Refused/);
    expect(lines[6]).toMatch(/^Kept/);
  });

  it("says where it is when an id is used again for other words", async () => {
    const s = (text: string) => env.say([{ id: "hn-40", space: P, is: "saw", from: "HN", words: { text, url: HN(40), who: "cy" } }], agent);
    const [a] = await s("Short");
    const [b] = await s("Short, and more");
    expect(b).toMatchObject({ was: "refused", code: "same_id" });
    expect(b?.was === "refused" ? b.says : "").toContain(a?.was === "kept" ? a.at : "?");
  });
});

describe("payments as they were read", () => {
  let gtm: Gtm;
  let env: Env;
  let dir: string;
  beforeAll(async () => {
    ({ dir } = kitshop());
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
    await gtm.truth.register(dir);
    env = createEnv(gtm);
  });
  afterAll(async () => {
    await gtm.store.close?.();
    rmSync(dir, { recursive: true, force: true });
  });
  const say = async (s: object) => (await env.say([{ id: newId(), space: P, is: "saw", from: "stripe.csv", ...s }], agent))[0];
  const stands = async (from = agent) => (await env.look({ at: P, kind: "stands" }, from)).groups[0]?.things[0]?.more?.join("\n") ?? "";
  const pay = (id: string, o: object = {}) => ({ id, amount: 30, currency: "USD", state: "paid", ...o });

  it("keep their ids, once each at the latest, and are never money earned", async () => {
    expect(await say({ payments: [pay("cs_1", { who: "Rosa" }), pay("cs_2")] })).toMatchObject({ was: "kept" });
    expect(await say({ payments: [pay("cs_2", { state: "refunded", refund: "re_2" })] })).toMatchObject({ was: "kept" });
    const all = await stands();
    expect(all).toMatch(/Payments read, not confirmed.*\(2\)/);
    expect(all).toContain("cs_1: $30 paid, Rosa");
    expect(all).toContain("cs_2: $30 refunded (refund re_2)");
    expect(all.split("cs_2").length).toBe(2);
    expect(all).not.toContain("What came back");
    expect((await gtm.results(P)).outcomes).toEqual([]);
    expect(JSON.stringify((await env.look({ at: P }, agent)).thing?.values ?? [])).not.toContain("Earned");
  });
  it("leave the list once they're confirmed, and come back if they're then refunded", async () => {
    await gtm.recordOutcome({ product: P, ref: "rosa", kind: "payment", value: 30, currency: "USD", observedAt: "2026-12-01", source: "stripe.csv", sourceRef: "cs_1", createdBy: "you" } as never);
    expect((await stands()).match(/not confirmed.*\((\d)\)/)?.[1]).toBe("1");
    await say({ payments: [pay("cs_1", { state: "refunded", refund: "re_1" })] });
    expect(await stands()).toContain("cs_1: $30 refunded (refund re_1)");
  });
  it("show nothing older once the latest reading is one already counted", async () => {
    const id = "cs_live_a1B2c3";
    await say({ payments: [pay(id, { state: "failed" })] });
    expect(await stands()).toContain(`${id}: $30 failed`);
    await say({ from: "Stripe", payments: [pay(id)] });
    await gtm.recordOutcome({ product: P, ref: "lars", kind: "payment", value: 30, currency: "USD", observedAt: "2026-12-01", source: "Stripe", sourceRef: id, createdBy: "you" } as never);
    expect(await stands()).not.toMatch(/a1B2c3: /);
  });
  it("take a short id for one payment only where it was read", async () => {
    await say({ from: "Shop", payments: [pay("1001")] });
    await say({ from: "PayPal", payments: [pay("1001", { amount: 12 })] });
    await say({ from: "shop", payments: [pay("1001", { state: "refunded" })] });
    const all = await stands();
    for (const x of ["1001: $12 paid", "1001: $30 refunded"]) expect(all).toContain(x);
    expect(all).not.toContain("1001: $30 paid");
  });
  it("tell nobody's name to whoever may not see people, and take no address or day to come", async () => {
    await say({ payments: [pay("cs_3", { who: "Imre" })] });
    const blind = { ...agent, people: [] };
    expect(await stands(blind)).toContain("cs_3");
    for (const kind of ["stands", "said"]) expect(JSON.stringify(await env.look({ at: P, kind }, blind))).not.toMatch(/Imre|Rosa/);
    expect(await say({ payments: [pay("cs_4", { who: "a@b.co" })] })).toMatchObject({ was: "refused" });
    expect(await say({ payments: [pay("cs_4", { day: "2999-01-01" })] })).toMatchObject({ was: "refused" });
    expect(await say({ payments: [pay("cs_4")], event: { sort: "asked", says: "x" } })).toMatchObject({ was: "refused" });
  });
  it("lets a view about nothing in particular be about the product", async () => {
    const t = (buildTwo(gtm, { cwd: dir }) as unknown as { _registeredTools: Record<string, { handler: (a: unknown, x: unknown) => Promise<{ content: { text: string }[] }>; inputSchema: { parse(v: unknown): unknown } }> })._registeredTools.say;
    expect((await t?.handler(t.inputSchema.parse({ say: [{ is: "think", id: "t1", says: "Prices don't match" }] }), {}))?.content[0]?.text).toMatch(/^Kept/);
  });
});
