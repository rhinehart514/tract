// A goal handed over once (docs/adr/0039): what's inside its limits happens without asking, whoever asks,
// and every limit holds: the money, the day, the number, what was allowed, and the person taking it back.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { BUDGETS_USD, promptFor, verbsEnv, verbsFor, type AgentRunner } from "../src/canvas/runner.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import type { AgentRequest } from "../src/core/types.ts";
import { ACTS } from "../src/env/acts.ts";
import { MAY, roundsOnce } from "../src/env/handover.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import { recordAsAgent } from "../src/env/money.ts";
import type { Speaker } from "../src/env/said.ts";
import { heldTo } from "../src/mcp/two.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { drawn, optionsOf, readForm, type Schema } from "../web/src/now/schema.ts";

const FIXTURE = fileURLToPath(new URL("fixtures/strelva", import.meta.url));
const TODAY = localDay();
const LATER = addDays(TODAY, 30);
const DAY = 86_400_000;
const agent = (name: string): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null });
const [claude, codex] = [agent("Claude Code"), agent("Codex")];
const ADS = { id: "ads.example", version: "1", name: "Ads", says: "Buys ads.", acts: [{ id: "ads.example/run", label: "Run an ad", then: "It buys the ad.", undo: "Pause it.", spends: true }, { id: "ads.example/pause", label: "Pause an ad", then: "It stops.", undo: "Run it." }] };

let root: string;
let gtm: Gtm;
let env: Env;
let person: Speaker;
let key: CryptoKey;
let goal: string;
let ran: AgentRequest[];
let stopped: number[];
let runner: AgentRunner;

const say = async (from: Speaker, s: Record<string, unknown>): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space: "shop", ...s }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const want = (from: Speaker, act: string, input: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => say(from, { is: "want", act, input, ...more });
const answer = async (r: Receipt, yes = true): Promise<Receipt> => {
  if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
  const a = { to: r.at, yes, digest: r.digest };
  return say(person, { space: r.at.split("/")[0], is: "answer", ...a, signed: await signAnswer(key, a) });
};
const HAND = { sales: 3, spend: 50, until: LATER, may: ["work", "ads.example/run"] };
const hand = async (more: Record<string, unknown> = {}) => expect(await answer(await want(claude, "hand-over", { ...HAND, ...more }, { on: goal }))).toMatchObject({ was: "done" });
const ad = (from: Speaker, spends: number) => want(from, "ads.example/run", {}, { for: goal, spends });
const work = (from: Speaker, ask = "Ask five owners why") => want(from, "work", { ask: `${ask} ${newId()}` }, { for: goal });
const look = async (): Promise<Thing> => {
  const t = (await env.look({ at: goal }, person)).thing;
  if (!t) throw new Error("no goal");
  return t;
};
const value = async (id: string) => (await look()).values?.find((v) => v.id === id)?.value ?? null;
const cancelled = async (id: number) => !(await gtm.requests.exists(id));
const finish = async (r: AgentRequest | undefined, costUsd: number | null, says = "Done.") => {
  await gtm.requests.spent(r?.id ?? 0, { costUsd, durationMs: 1, model: "test" });
  await gtm.requests.resolve(r?.id ?? 0, says);
};

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "tract-handover-"));
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  cpSync(FIXTURE, join(root, "shop"), { recursive: true });
  const f = join(root, "shop", "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", "product: shop"));
  await gtm.truth.register(join(root, "shop"));
  ran = [];
  stopped = [];
  // As the real one does: it takes the request, and the run goes on.
  runner = { name: "Claude", run: async (r: AgentRequest) => void ran.push(await gtm.requests.start(r.id, "claude")), stop: (id: number) => void stopped.push(id) } as unknown as AgentRunner;
  env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  key = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
  await answer(await say(claude, { space: "~", is: "want", act: "pack", input: { pack: ADS } }));
  goal = (await want(person, "goal", { goal: "Sell the first kits" })).was === "done" ? ((await env.look({ at: "shop", kind: "goal" }, person)).groups[0]?.things[0]?.at ?? "") : "";
});
afterEach(async () => {
  await gtm.close();
  rmSync(root, { recursive: true, force: true });
});

describe("handing a goal over", () => {
  it("takes one signed yes over every limit in words, and nothing before it", async () => {
    expect(await ad(codex, 5)).toMatchObject({ was: "waiting" });
    const r = await want(claude, "hand-over", { ...HAND, rules: "Never offer a discount" }, { on: goal });
    if (r.was !== "waiting") throw new Error(r.was);
    for (const w of ["3 sales", "$50", "have an agent do a piece of work", "run an ad (Ads, which spends money)", "10 of them", "Never offer a discount", LATER.slice(0, 4)]) expect(r.plan.shows).toContain(w);
    expect(r.plan.shows).not.toMatch(/\d{4}, \d{4}|ads\.example/);
    expect((await ad(codex, 5)).was).toBe("waiting");
    await answer(r);
    // Any agent, not only the one that asked for it.
    expect([(await ad(codex, 5)).was, (await ad(claude, 5)).was, (await work(codex)).was]).toEqual(["done", "done", "done"]);
    expect(ran).toHaveLength(1);
    expect((await look()).state).toMatchObject({ id: "handed" });
  });
  it("covers only what says it's for the goal, and only what was allowed", async () => {
    await hand();
    expect((await want(codex, "ads.example/run", {}, { spends: 5 })).was).toBe("waiting");
    expect(await want(codex, "ads.example/pause", {}, { for: goal })).toMatchObject({ was: "waiting", says: expect.stringContaining("isn't one of the things") });
    // What a person reads each time is still theirs.
    for (const act of ["predict", "bet", "result", "allow", "start", "hand-over", "drop-version"]) expect(await want(claude, "hand-over", { ...HAND, may: [act] }, { on: goal })).toMatchObject({ was: "refused", code: "not_allowed" });
  });
  it("can't be asked for with no target, two targets, or a day that's gone", async () => {
    for (const bad of [{ sales: undefined }, { earn: 500 }, { until: addDays(TODAY, -1) }, { spend: 0 }, { may: [] }]) {
      const input = Object.fromEntries(Object.entries({ ...HAND, ...bad }).filter(([, v]) => v !== undefined));
      expect((await want(claude, "hand-over", input, { on: goal })).was).toBe("refused");
    }
  });
  it("knows only acts Cofork has, none a person has to read each time", () => {
    for (const act of Object.keys(MAY)) {
      expect(ACTS[act], act).toBeDefined();
      expect(ACTS[act]?.ahead, act).not.toBe(false);
    }
  });
});

describe("its money", () => {
  it("never goes past the amount: what may still be spent counts until it's said what it cost", async () => {
    await hand();
    const first = await ad(codex, 40);
    expect(first.was).toBe("done");
    expect([await value("held"), await value("left")]).toEqual([40, 10]);
    expect(await ad(claude, 11)).toMatchObject({ was: "waiting", says: "It could cost $11, and the goal has $10 left." });
    // Its maker says what it really cost, and the rest comes back.
    if (first.was !== "done") throw new Error("not done");
    expect(await say(claude, { is: "did", says: "Ran it", day: TODAY, for: first.at, spent: 25 })).toMatchObject({ was: "kept" });
    expect([await value("spent"), await value("held"), await value("left")]).toEqual([25, null, 25]);
    expect((await ad(codex, 25)).was).toBe("done");
  });
  it("counts what nobody reported as all of it, and shows what went over", async () => {
    await hand();
    const [a, b] = [await ad(claude, 10), await ad(claude, 10)];
    if (a.was !== "done" || b.was !== "done") throw new Error("not done");
    await say(claude, { is: "did", says: "Ran it", day: TODAY, for: a.at });
    await say(claude, { is: "did", says: "It ran past", day: TODAY, for: b.at, spent: 14 });
    expect(await value("spent")).toBe(24);
    expect((await look()).more?.join(" ")).toContain("cost more than it said it would");
  });
  it("lets one of two agents have the last dollar, never both", async () => {
    await hand({ spend: 30 });
    const other = createEnv(gtm, { runner: () => runner });
    const ask = () => ({ id: newId(), space: "shop", is: "want", act: "ads.example/run", input: {}, for: goal, spends: 20 });
    const got = (await Promise.all([env, other, env, other].map((e, i) => e.say([ask()], i % 2 ? codex : claude)))).flat().map((r) => r.was);
    expect(got.sort()).toEqual(["done", "waiting", "waiting", "waiting"]);
  });
  it("has agents' own work in it: the most until it ends, then what it cost, or the most when nobody knows", async () => {
    await hand();
    await work(codex);
    expect(await value("held")).toBe(BUDGETS_USD.board);
    await finish(ran[0], 0.4);
    expect([await value("spent"), await value("held")]).toEqual([0.4, null]);
    await work(codex);
    await finish(ran[1], null);
    expect(await value("spent")).toBe(1.4);
  });
  it("has a change to the code in it once it's asked for, though nobody started it", async () => {
    await hand({ may: ["code"] });
    const quiet = createEnv(gtm);
    const [r] = await quiet.say([{ id: newId(), space: "shop", is: "want", act: "code", input: { title: "Shorter form", change: "Ask for one thing" }, for: goal }], codex);
    expect(r).toMatchObject({ was: "done" });
    expect(await value("held")).toBe(BUDGETS_USD.change);
  });
  it("is asked for by anything that spends, and by nothing else", async () => {
    await hand();
    expect(await want(codex, "ads.example/run", {}, { for: goal })).toMatchObject({ was: "refused", says: expect.stringContaining("Say the most it may cost") });
    expect((await want(codex, "ads.example/pause", {}, { for: goal, spends: 5 })).was).toBe("refused");
    expect((await want(codex, "work", { ask: "x" }, { for: goal, spends: 5 })).was).toBe("refused");
    // So many times a day is no limit on money.
    expect(await want(codex, "allow", { act: "ads.example/run", times: 2, per: "day", until: LATER })).toMatchObject({ was: "refused", code: "not_allowed" });
  });
});

describe("when it ends", () => {
  const pay = (n: number) => ({ product: "shop", ref: "launch", kind: "payment" as const, value: 49, currency: "USD", observedAt: TODAY, source: "Stripe", sourceRef: `cs_${n}`, createdBy: "Codex" });
  it("is reached by sales a person or a receipt vouched for, and never by an agent's word", async () => {
    await gtm.recordOutcome(pay(0));
    // Later than the sale above by the clock the store goes by, in whole seconds.
    await new Promise((r) => setTimeout(r, 1100));
    await hand({ sales: 2 });
    expect(await value("so-far")).toBe(0);
    for (const n of [1, 2]) expect((await recordAsAgent(gtm, codex, pay(n))).waiting).not.toBeNull();
    expect([await value("so-far"), (await look()).state?.id]).toEqual([0, "handed"]);
    for (const t of (await env.look({ at: "shop", kind: "waiting" }, person)).groups[0]?.things ?? []) if (t.asks?.act === "result" && t.waits) await answer({ id: "", was: "waiting", at: t.at, ...t.waits });
    expect(await look()).toMatchObject({ state: { id: "reached" }, says: expect.stringContaining("2 of 2 sales") });
    expect(await ad(codex, 1)).toMatchObject({ was: "waiting", says: expect.stringContaining("reached") });
  });
  it("counts money earned, and which sales came through its own words", async () => {
    await hand({ sales: undefined, earn: 90 });
    await want(codex, "draft", { id: "launch", kind: "post", body: "Mice in the walls?" }, { for: goal });
    await gtm.recordOutcome(pay(1));
    expect([await value("so-far"), await value("ours")]).toEqual([49, 1]);
  });
  it("holds for its last day and not the next", async () => {
    await hand({ until: TODAY });
    expect((await ad(codex, 1)).was).toBe("done");
    env = createEnv(gtm, { runner: () => runner, today: () => addDays(TODAY, 1) });
    expect(await ad(codex, 1)).toMatchObject({ was: "waiting", says: expect.stringContaining("last day") });
  });
  it("does so many things a day", async () => {
    await hand({ a_day: 2 });
    expect([(await ad(codex, 1)).was, (await ad(codex, 1)).was, (await ad(codex, 1)).was]).toEqual(["done", "done", "waiting"]);
  });
  it("is taken back at once by anyone, with what hadn't been done called off", async () => {
    await hand();
    const bought = await ad(codex, 10);
    await work(codex);
    expect(await want(codex, "take-back", {}, { on: goal })).toMatchObject({ was: "done", says: expect.stringContaining("2 things were called off") });
    expect(stopped).toEqual([ran[0]?.id]);
    expect(await cancelled(ran[0]?.id ?? 0)).toBe(true);
    expect((await ad(codex, 1)).was).toBe("waiting");
    if (bought.was !== "done") throw new Error("not done");
    expect((await env.look({ at: bought.at }, person)).thing?.state?.id).toBe("failed");
    // Handed over again, it starts from zero.
    await hand();
    expect(await value("spent")).toBe(0);
  });
  it("ends when the goal is put away", async () => {
    await hand();
    await answer(await want(person, "put-away", { why: "Not now" }, { on: goal }));
    expect((await ad(codex, 1)).was).toBe("waiting");
  });
  it("doesn't cover a pack put in again since, which may mean something else by it", async () => {
    await hand();
    await answer(await say(claude, { space: "~", is: "want", act: "pack", input: { pack: { ...ADS, version: "2" } } }));
    expect(await ad(codex, 1)).toMatchObject({ was: "waiting", says: expect.stringContaining("changed after") });
  });
});

describe("a round a day", () => {
  it("starts one, leaves it be, picks up what was left, and goes again tomorrow", async () => {
    await hand({ rules: "Never offer a discount" });
    expect((await roundsOnce(gtm, env, runner)).map((t) => t.did)).toEqual(["round"]);
    expect(await roundsOnce(gtm, env, runner)).toEqual([]);
    const [first] = ran;
    for (const w of ["Sell the first kits", "0 of 3 sales", "Never offer a discount", "ads.example/run", "This is the first round"]) expect(first?.instruction).toContain(w);
    await finish(first, 0.3, "Nobody has seen the page. Asked two forums.");
    expect(await roundsOnce(gtm, env, runner)).toEqual([]);
    // Asked for by a round, which has no agent to start it with.
    await createEnv(gtm).say([{ id: newId(), space: "shop", is: "want", act: "work", input: { ask: "Read the two threads" }, for: goal }], codex);
    expect((await roundsOnce(gtm, env, runner)).map((t) => [t.did, t.says])).toEqual([["carried on", "Read the two threads"]]);
    await finish(ran[1], 0.2);
    expect((await roundsOnce(gtm, env, runner, Date.now() + DAY)).map((t) => t.did)).toEqual(["round"]);
    // The next agent gets what the last one found, whichever it is.
    expect(ran[2]?.instruction).toContain("Asked two forums");
    expect(ran[2]?.instruction).toContain("$0.50 spent");
  });
  it("does nothing for a goal nobody handed over, or one that ended", async () => {
    expect(await roundsOnce(gtm, env, runner)).toEqual([]);
    await hand();
    await want(person, "take-back", {}, { on: goal });
    expect(await roundsOnce(gtm, env, runner)).toEqual([]);
    expect(await want(codex, "round", {}, { on: goal })).toMatchObject({ was: "refused" });
    expect(ran).toEqual([]);
  });
  it("holds its agent to the goal's own acts, whatever a page tells it", async () => {
    await hand();
    await roundsOnce(gtm, env, runner);
    const r = ran[0];
    const v = r ? verbsFor(r.instruction) : null;
    expect(v).toEqual({ goal, says: ["idea", "evidence", "assume", "draft", "work", "ads.example/run"] });
    expect(verbsEnv(v ?? {})).toEqual({ TRACT_FOR: goal, TRACT_SAYS: "idea,evidence,assume,draft,work,ads.example/run" });
    const says = v?.says.join(",");
    expect(["result", "hand-over", "code", "pack"].map((act) => heldTo(says, { is: "want", act }))).toEqual([false, false, false, false]);
    expect(heldTo(says, { is: "did" })).toBe(false);
    expect(r && promptFor(r, [], [])).not.toContain("propose_architecture");
    expect(verbsFor("Write a post")).toBeNull();
  });
});

describe("the form", () => {
  it("offers what can be allowed by name, packs' acts too, and sends their ids", async () => {
    const input = (await look()).can?.find((c) => c.act === "hand-over")?.input as Schema;
    const may = (input.properties as Record<string, Schema>).may ?? {};
    expect(drawn(may, input)).toBe("several");
    expect(optionsOf(may).map((o) => o.label)).toEqual(expect.arrayContaining(["Have an agent do a piece of work", "Run an ad (Ads, spends money)"]));
    expect(readForm(may, input, "work\nads.example/run", true).value).toEqual(["work", "ads.example/run"]);
    expect(readForm(may, input, "", true).wrong.size).toBe(1);
  });
});
