// Bets that share one goal's money, work, decisions and people (docs/adr/0058): each says what it has to
// show first, gets a small equal start, earns more by showing it, and stops by its own terms.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { split, type Bet, type Pool } from "../src/core/allocate.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { judge, type Counts, type Terms } from "../src/core/terms.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signWant } from "../src/protocol/sign.ts";
import type { Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";

const TODAY = localDay();
const SOON = addDays(TODAY, 7);
const pool = (more: Partial<Pool> = {}): Pool => ({ work: 12, money: 60, decisions: 6, people: 40, at_once: 3, until: SOON, ...more });
const bet = (at: string, more: Partial<Bet> = {}): Bet => ({ at, level: 0, over: null, far: 0, used: { work: 0, money: 0, decisions: 0, people: 0 }, turns: 0, busy: false, order: Number(at), ...more });
const counts = (of: Record<string, number>): Counts => (k) => (k in of ? { n: of[k] ?? 0, word: 0 } : null);

describe("what a bet has to show", () => {
  const terms = (...steps: Terms["steps"]): Terms => ({ steps, stop: [] });
  it("fits the kind of bet: a sale, a search page, a product, a partner, an ad", () => {
    const of: [Terms["steps"][number]["if"], Record<string, number>, Record<string, number>][] = [
      [[{ of: "reply", at_least: 3 }], { reply: 2 }, { reply: 3 }],
      [[{ of: "clicks", at_least: 20, page: "/rats" }], { clicks: 4 }, { clicks: 25 }],
      [[{ of: "signup", at_least: 30, out_of: { of: "visit", at_least: 100 } }], { signup: 30, visit: 50 }, { signup: 40, visit: 100 }],
      [[{ of: "intro_made", at_least: 1 }], { intro_made: 0 }, { intro_made: 1 }],
      [[{ of: "payment", at_least: 2, each_under: 20 }], { payment: 2, spent: 90 }, { payment: 5, spent: 90 }],
    ];
    for (const [tests, before, after] of of) {
      expect(judge(terms({ if: tests, by: SOON }), counts(before), TODAY)).toMatchObject({ is: "open", level: 0 });
      expect(judge(terms({ if: tests, by: SOON }), counts(after), TODAY)).toMatchObject({ is: "met", level: 1 });
    }
  });
  it("says it can't be told when nothing counts it, and that it's late once its day has passed", () => {
    const t = terms({ if: [{ of: "clicks", at_least: 20 }], by: SOON });
    expect(judge(t, counts({}), TODAY).is).toBe("blind");
    expect(judge(t, counts({ clicks: 3 }), addDays(SOON, 1)).is).toBe("late");
  });
  it("ends on its own terms, and never on a few", () => {
    const t: Terms = { steps: [{ if: [{ of: "reply", at_least: 5 }], by: SOON }], stop: [{ of: "reply", at_most: 2, out_of: { of: "reached", at_least: 50 } }] };
    expect(judge(t, counts({ reply: 0, reached: 10 }), TODAY).is).toBe("open");
    expect(judge(t, counts({ reply: 1, reached: 50 }), TODAY).is).toBe("stop");
    expect(judge(t, counts({ reply: 4, reached: 50 }), TODAY).is).toBe("open");
  });
});

describe("sharing out", () => {
  it("starts everyone small and equal, never one with more than a third", () => {
    const s = split(pool(), [bet("1"), bet("2")], TODAY);
    expect(s.shares.map((x) => x.may.work)).toEqual([3, 3]);
    expect(split(pool(), [bet("1")], TODAY).shares[0]?.may.work).toBe(4);
  });
  it("gives more to what showed it, and never past what there is", () => {
    const s = split(pool(), [bet("1", { level: 1 }), bet("2"), bet("3", { level: 4 })], TODAY);
    expect(s.shares.map((x) => x.may.work)).toEqual([6, 2, 12]);
  });
  it("tries each one once before any twice, then follows what's furthest, with one turn in four for the rest", () => {
    expect(split(pool(), [bet("1", { turns: 1, far: 0.9 }), bet("2")], TODAY).next?.at).toBe("2");
    expect(split(pool(), [bet("1", { turns: 1 }), bet("2", { turns: 1, far: 0.5 })], TODAY).next?.at).toBe("2");
    expect(split(pool(), [bet("1", { turns: 1 }), bet("2", { turns: 2, far: 0.5 })], TODAY).next?.at).toBe("1");
  });
  it("follows what's shown the most when every one has had as many turns", () => {
    const next = split(pool(), [bet("1", { turns: 1 }), bet("2", { turns: 1, level: 1 }), bet("3", { turns: 1 })], TODAY).next;
    expect(next).toEqual({ at: "2", why: "It has shown the most: 1 of its steps." });
  });
  it("puts the one that needs the person less ahead, all else equal, however little the other cost", () => {
    const [cheap, alone] = [bet("1", { turns: 1, used: { work: 0.2, money: 0, decisions: 2, people: 0 } }), bet("2", { turns: 1, used: { work: 2, money: 0, decisions: 0, people: 0 } })];
    expect(split(pool(), [cheap, alone], TODAY).next?.at).toBe("2");
  });
  it("gives nothing without terms, when it's over, when it's late, or when as many as may are going", () => {
    expect(split(pool(), [bet("1", { level: null })], TODAY).next).toBeNull();
    expect(split(pool(), [bet("1", { over: "It was stopped." })], TODAY).next).toBeNull();
    expect(split(pool({ until: addDays(TODAY, -1) }), [bet("1")], TODAY).next).toBeNull();
    expect(split(pool({ at_once: 1 }), [bet("1", { busy: true, turns: 1 }), bet("2")], TODAY).next).toBeNull();
  });
  it("finds the good one for less than giving every one the same", () => {
    // Made up: ten bets, one answers one turn in two, the rest one in twenty-five. What's compared is how the
    // same turns are spent, not what any market would do.
    const run = (seed: number, shared: boolean): number => {
      let x = seed;
      const roll = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
      const good = 1 + Math.floor(roll() * 10);
      const bets = Array.from({ length: 10 }, (_, i) => bet(String(i + 1)));
      const wins = new Map<string, number>();
      for (let turn = 0; turn < 60; turn++) {
        const at = shared ? split(pool({ work: 60 }), bets, TODAY).next?.at : String((turn % 10) + 1);
        const b = bets.find((y) => y.at === at);
        if (!b) break;
        b.turns++;
        b.used = { ...b.used, work: b.used.work + 1 };
        if (roll() < (Number(at) === good ? 0.5 : 0.04)) wins.set(b.at, (wins.get(b.at) ?? 0) + 1);
        b.level = Math.min(3, Math.floor((wins.get(b.at) ?? 0) / 2));
        b.far = ((wins.get(b.at) ?? 0) % 2) / 2;
      }
      return [...wins.values()].reduce((n, y) => n + y, 0);
    };
    const mean = (shared: boolean) => Array.from({ length: 200 }, (_, i) => run(i * 7919 + 1, shared)).reduce((n, y) => n + y, 0) / 200;
    expect(mean(true)).toBeGreaterThan(mean(false) * 1.5);
  });
});

describe("a goal that was given something", () => {
  const FIXTURE = fileURLToPath(new URL("fixtures/strelva", import.meta.url));
  const agent = (name: string): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null });
  const [claude, codex] = [agent("Claude Code"), agent("Codex")];
  let root: string;
  let gtm: Gtm;
  let env: Env;
  let person: Speaker;
  let key: CryptoKey;
  let goal: string;
  const say = async (from: Speaker, s: Record<string, unknown>): Promise<Receipt> => {
    const [r] = await env.say([{ id: newId(), space: "shop", ...s }], from);
    if (!r) throw new Error("no receipt");
    return r;
  };
  const want = (from: Speaker, act: string, input: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => say(from, { is: "want", act, input, ...more });
  const mine = async (act: string, input: Record<string, unknown>, on: string): Promise<Receipt> => {
    const s = { id: newId(), space: "shop", is: "want" as const, act, input, on };
    const [r] = await env.say([{ ...s, signed: await signWant(key, s) }], person);
    if (!r) throw new Error("no receipt");
    return r;
  };
  const says = (r: Receipt) => ("says" in r ? (r.says ?? "") : "");
  const all = async (kind: string): Promise<Thing[]> => (await env.look({ at: "shop", kind }, person)).groups[0]?.things ?? [];
  const TERMS = { steps: [{ if: [{ of: "reply", at_least: 2 }], by: SOON }, { if: [{ of: "payment", at_least: 1 }], by: addDays(SOON, 7) }], stop: [{ of: "against", at_least: 3 }] };
  const idea = async (name: string, terms: object | null = TERMS): Promise<string> => {
    expect(await want(claude, "idea", { name, says: `${name} in a sentence`, who: "Shops" }, { on: goal })).toMatchObject({ was: "done" });
    const at = (await all("idea")).find((x) => x.name === name)?.at ?? "";
    if (terms) expect(await want(claude, "set-terms", terms as Record<string, unknown>, { on: at })).toMatchObject({ was: "done" });
    return at;
  };
  const give = (more: object = {}) => mine("give-resources", { work: 12, money: 30, decisions: 2, people: 20, at_once: 2, until: SOON, ...more }, goal);

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "tract-portfolio-"));
    gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
    cpSync(FIXTURE, join(root, "shop"), { recursive: true });
    const f = join(root, "shop", "strelva.tract");
    writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", "product: shop"));
    await gtm.truth.register(join(root, "shop"));
    env = createEnv(gtm);
    const k = await makeKey();
    key = k.key.privateKey;
    person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
    await want(claude, "goal", { goal: "Ten paying shops", measure: "10 pay" });
    goal = (await all("goal")).find((g) => g.name.includes("Ten paying"))?.at ?? "";
  });
  afterEach(async () => {
    await gtm.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("is only given by the person", async () => {
    expect(await want(claude, "give-resources", { work: 12, until: SOON }, { on: goal })).toMatchObject({ was: "waiting" });
    expect(await give()).toMatchObject({ was: "done" });
  });
  it("hands two agents two bets, a third nothing, and passes the note on", async () => {
    const [a, b] = [await idea("Sell to shops"), await idea("Sell to cafes")];
    await idea("No terms", null);
    await give();
    const [x, y] = await Promise.all([want(claude, "take-turn", {}, { on: goal }), want(claude, "take-turn", {}, { on: goal })]);
    expect([says(x), says(y)].map((s) => /^Yours: (\S+),/.exec(s)?.[1]).sort()).toEqual([a, b].sort());
    expect(await want(codex, "take-turn", {}, { on: goal })).toMatchObject({ was: "refused" });
    expect(await want(claude, "end-turn", { spent: 0.4, note: "Ask the owners, not the staff." }, { on: a })).toMatchObject({ was: "done" });
    expect(await want(claude, "end-turn", { spent: 0.1 }, { on: b })).toMatchObject({ was: "done" });
    const third = says(await want(codex, "take-turn", {}, { on: goal }));
    expect(third).toMatch(/^Yours: /);
    const [s] = await all("share");
    expect((s?.data as { bets: { at: string; used: { work: number } }[] }).bets.find((q) => q.at === a)?.used.work).toBeGreaterThanOrEqual(0.4);
  });
  it("lets nobody move the line once it has begun but the person", async () => {
    const a = await idea("Sell to shops");
    await give();
    await want(claude, "take-turn", {}, { on: goal });
    const easy = { steps: [{ if: [{ of: "visit", at_least: 1 }], by: SOON }] };
    expect(await want(claude, "set-terms", easy, { on: a })).toMatchObject({ was: "refused" });
    expect(await mine("set-terms", easy, a)).toMatchObject({ was: "done" });
  });
  it("counts what came back, leaves out an agent's bare word, and gives more once it's shown", async () => {
    const a = await idea("Sell to shops");
    await idea("Sell to cafes");
    await give();
    const ref = `idea-${a.split("/").at(-1) ?? ""}`;
    const may = async () => ((await all("share"))[0]?.data as { bets: { at: string; may: { work: number }; judged: { level: number } }[] }).bets.find((q) => q.at === a);
    expect(await may()).toMatchObject({ may: { work: 3 }, judged: { level: 0 } });
    await want(claude, "result", { ref, kind: "reply", value: 5, on: TODAY, source: "me" });
    expect(await may()).toMatchObject({ judged: { level: 0 } });
    await want(claude, "result", { ref, kind: "reply", value: 2, on: TODAY, source: "Gmail", source_ref: "thread-1" });
    expect(await may()).toMatchObject({ may: { work: 9 }, judged: { level: 1 } });
  });
  it("holds an agent to its bet's decisions, and never the person", async () => {
    const a = await idea("Sell to shops");
    await give({ decisions: 1 });
    expect(await want(claude, "fork-idea", { ways: 2 }, { on: a })).toMatchObject({ was: "waiting" });
    expect(await want(claude, "keep-running", { for: "shops" }, { on: a })).toMatchObject({ was: "refused" });
    expect(await mine("keep-running", { for: "shops" }, a)).toMatchObject({ was: "done" });
  });
  it("asks for terms before an agent tries an idea for real", async () => {
    const bare = await idea("Sell to shops", null);
    expect(says(await want(claude, "try", { find: "shop owners asking for it" }, { on: bare }))).toContain("set-terms");
  });
  it("refuses terms that are true before anything happens", async () => {
    const a = await idea("Sell to shops", null);
    expect(await want(claude, "set-terms", { steps: [{ if: [{ of: "cancel", at_most: 3 }], by: SOON }] }, { on: a })).toMatchObject({ was: "refused" });
    expect(await want(claude, "set-terms", { ...TERMS, stop: [{ of: "reply", at_most: 0 }] }, { on: a })).toMatchObject({ was: "refused" });
  });
  it("says at once when nothing counts what was asked for, in whatever words", async () => {
    const a = await idea("Sell to shops", null);
    const of = async (x: string) => says(await want(claude, "set-terms", { steps: [{ if: [{ of: x, at_least: 3 }], by: SOON }] }, { on: a }));
    for (const x of ["evidence", "sources", "pages", "proof", "prospects", "people with a dated violation"]) expect(await of(x)).toContain(`nothing here counts “${x}” yet`);
    for (const x of ["for", "people", "reply", "payment", "booking"]) expect(await of(x)).not.toContain("nothing here counts");
  });
  it("tells whoever has a turn what makes a page count", async () => {
    await idea("Sell to shops");
    await give();
    expect(says(await want(claude, "take-turn", {}, { on: goal }))).toMatch(/counts only once you want `evidence`/);
  });
  it("is told in where things stand", async () => {
    await idea("Sell to shops");
    await give();
    const told = (await all("stands"))[0]?.more?.join("\n") ?? "";
    expect(told).toContain("Who gets what, and who's next");
    expect(told).toContain("Sell to shops");
  });
});
