// What happened (src/env/signals.ts): events anyone files, and finds, results and breaks Tract already holds.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import { refOfItem } from "../src/env/flowstore.ts";
import { setOff } from "../src/core/flow.ts";
import { readSignals } from "../src/env/signals.ts";
import type { Speaker } from "../src/env/said.ts";
import { terminal } from "../src/env/terminal.ts";
import { newId } from "../src/protocol/client.ts";
import type { Happening, Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { startRepo } from "../src/truth/start.ts";
import { kitshop } from "./kitshop.ts";

const TODAY = localDay();
const ago = (n: number) => addDays(TODAY, -n);
const P = "kitshop";
const Q = "second";
let gtm: Gtm;
let env: Env;
const dirs: string[] = [];

// A product with nothing but its folder: no code, no numbers.
const bare = async (slug: string) => {
  const dir = mkdtempSync(join(tmpdir(), `tract-${slug}-`));
  dirs.push(dir);
  startRepo(dir, { slug, name: slug });
  await gtm.truth.register(dir);
};

const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
const blind: Speaker = { ...agent, key: "3", people: [] };

const file = async (event: Partial<Happening>, o: { space?: string; from?: string; who?: Speaker; id?: string } = {}): Promise<Receipt> => {
  const [r] = await env.say([{ id: o.id ?? newId(), space: o.space ?? P, is: "saw", from: o.from ?? "Stripe", event: { sort: "cancelled", says: "Stopped the plan.", ...event } }], o.who ?? agent);
  return r as Receipt;
};
const signals = async (from = agent, space = P): Promise<Thing[]> => (await env.look({ at: space, kind: "signal", limit: 200 }, from)).groups[0]?.things ?? [];
const one = async (at: string, from = agent) => (await env.look({ at }, from)).thing as Thing;
const value = (t: Thing, id: string) => t.values?.find((v) => v.id === id)?.value ?? null;

beforeAll(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  const k = kitshop();
  dirs.push(k.dir);
  await gtm.truth.register(k.dir);
  await bare(Q);
  env = createEnv(gtm);
});
afterAll(async () => {
  await gtm.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("filing something that happened", () => {
  it("is kept and reads as a signal", async () => {
    expect((await file({ says: "Cancelled the yearly plan.", key: "sub_1", facts: { plan: "pro", rooms: 14 } })).was).toBe("kept");
    const [s] = await readSignals(gtm, P);
    expect(s).toMatchObject({ sort: "cancelled", says: "Cancelled the yearly plan.", words: "", from: "Stripe", proven: "said", person: false, day: TODAY });
    expect(s?.facts).toMatchObject({ plan: "pro", rooms: 14, sort: "cancelled", from: "Stripe" });
    expect(s?.facts).not.toHaveProperty("amount");
  });
  it("is one signal for one source's id, read as the latest, under the same name", async () => {
    const before = await readSignals(gtm, P);
    await file({ says: "Cancelled, then asked for a refund.", key: "sub_1" });
    const after = await readSignals(gtm, P);
    expect(after).toHaveLength(before.length);
    expect(after[0]).toMatchObject({ id: before[0]?.id, recordedAt: before[0]?.recordedAt, says: "Cancelled, then asked for a refund." });
    // The same key from somewhere else is something else.
    await file({ key: "sub_1" }, { from: "Paddle" });
    expect(await readSignals(gtm, P)).toHaveLength(before.length + 1);
  });
  it.each([
    ["money", { sort: "payment" }, "result"],
    ["a result by another name", { sort: "signup" }, "result"],
    ["a broken number", { sort: "fell" }, "numbers"],
    ["a find", { sort: "found" }, "find"],
    ["a sentence as a sort", { sort: "They left" }, "lowercase"],
    ["an email in what it says", { says: "dee@example.com left" }, "email"],
    ["an email as who", { who: "dee@example.com" }, "email"],
    ["an email as the key", { key: "dee@example.com" }, "email"],
    ["a day to come", { day: addDays(TODAY, 2) }, "hasn't happened"],
  ])("refuses %s", async (_what, bad, why) => {
    const r = await file(bad as Partial<Happening>);
    expect(r).toMatchObject({ was: "refused", code: "invalid" });
    expect(r.was === "refused" && r.says).toContain(why);
  });
  it("takes exactly one of numbers, words or an event", async () => {
    const [r] = await env.say([{ id: newId(), space: P, is: "saw", from: "x", event: { sort: "asked", says: "Hi" }, words: { text: "Hi", url: "https://x.example/1" } }], agent);
    expect(r).toMatchObject({ was: "refused", code: "invalid" });
  });
});

describe("a product with no code and no numbers", () => {
  it("takes and shows what happened", async () => {
    await bare("plain");
    expect((await file({ sort: "asked", says: "Do you ship abroad?" }, { space: "plain" })).was).toBe("kept");
    expect((await signals(agent, "plain")).map((t) => t.says)).toEqual(["Do you ship abroad?"]);
  });
});

describe("people", () => {
  it("keeps what happened to someone from whoever may not see people, in the signal and in what was said", async () => {
    const r = await file({ sort: "asked", says: "Dee Alvarez wants a smaller kit.", who: "Dee Alvarez", url: "https://forum.example/t/9" });
    const at = r.was === "kept" ? r.at : "";
    expect((await signals()).map((t) => t.says)).toContain("Dee Alvarez wants a smaller kit.");
    expect(JSON.stringify(await signals(blind))).not.toContain("Dee");
    expect(JSON.stringify(await env.look({ at }, blind))).not.toContain("Dee");
    expect(JSON.stringify(await env.look({ at: P, kind: "said", limit: 200 }, blind))).not.toContain("Dee");
  });
});

describe("what Tract already holds", () => {
  it("shows finds and results, one for a day of visits, money first", async () => {
    await gtm.signal.addSignal({ product: P, kind: "person", title: "Can't find where mice get in", evidence: "I can't work out where they get in", sourceUrl: "https://forum.example/t/1", sourceName: "The forum", entity: { kind: "person", name: "Sam Reed" } });
    const o = { product: P, asset: null, currency: null, observedAt: TODAY, source: "Vercel", createdBy: "Codex" };
    for (const n of [1, 2]) await gtm.outcomes.record({ ...o, ref: "hn", kind: "visit", value: 6, sourceRef: `v${n}` });
    await gtm.outcomes.record({ ...o, ref: "hn", kind: "payment", value: 29, currency: "USD", source: "Stripe", sourceRef: "ch_1" });
    const all = await readSignals(gtm, P);
    expect(all.find((s) => s.sort === "found")).toMatchObject({ words: "I can't work out where they get in", who: "Sam Reed", proven: "linked", person: true });
    expect(all.filter((s) => s.sort === "visit")).toHaveLength(1);
    expect(all.find((s) => s.sort === "visit")?.says).toContain("12 visits");
    expect(all.find((s) => s.sort === "payment")).toMatchObject({ proven: "confirmed", ref: "hn", facts: { amount: 29 } });
    const things = await signals();
    expect(value(things[0] as Thing, "cost")).toBe("money");
    expect(value(things[0] as Thing, "amount")).toBe(29);
    expect(value(things.at(-1) as Thing, "cost")).toBe("click");
    expect((await signals(blind)).map((t) => value(t, "sort"))).not.toContain("found");
  });
  it("only gives what was learned since", async () => {
    expect(await readSignals(gtm, P, { since: "2999-01-01 00:00:00" })).toEqual([]);
    expect((await readSignals(gtm, P, { since: "2000-01-01T00:00:00.000Z" })).length).toBeGreaterThan(3);
  });
  it("shows a number that broke, and keeps its name when a late reading moves the day", async () => {
    await bare("broke");
    const arch = await gtm.truth.architecture("broke");
    await gtm.truth.saveProduction("broke", { ...arch, nodes: [...arch.nodes, { id: "home", kind: "surface", surface: "human", label: "home", status: "live", url: "https://broke.example/" }] });
    await gtm.record.read(Array.from({ length: 60 }, (_, i) => ({ site: "broke.example", source: "Google search", metric: "views", about: "", day: ago(62 - i), value: i < 45 ? 200 + (i % 3) : 40 + (i % 3) })));
    const s = (await readSignals(gtm, "broke")).find((x) => x.sort === "fell");
    expect(s).toMatchObject({ proven: "confirmed", person: false, from: "Google search" });
    expect(s?.recordedAt.slice(0, 4)).toBe(new Date().toISOString().slice(0, 4));
    // A flow took it when it looked like it fell two days earlier.
    const was = `break-${addDays(s?.day ?? "", -2)} Google search views`;
    await gtm.flows.start({ space: "broke", flow: "f", signal: was, sort: "fell", name: "Fell", turn: 1, walker: setOff("a", {}, Date.now(), 1) });
    expect((await readSignals(gtm, "broke")).filter((x) => x.sort === "fell").map((x) => x.id)).toEqual([was]);
    const [t] = await signals(agent, "broke");
    expect(t?.state?.id).toBe("acted");
    expect((await one(t?.links?.[0]?.to ?? "")).kind).toBe("break");
  });
});

describe("what came of the last ones like it", () => {
  it("counts them here and in the products the speaker may read, and says nothing else about them", async () => {
    for (const [n, kind] of [[1, "reply"], [2, "payment"]] as const) {
      const item = await gtm.flows.start({ space: Q, flow: "f", signal: `event-${900 + n}`, sort: "cancelled", name: "Secret Person cancelled", turn: 1, walker: setOff("a", {}, Date.now(), 1) });
      const wake = await gtm.flows.wake({ item: item?.id ?? 0, step: 1, space: Q, flow: "f", turn: 1, box: "a", ask: { job: "write" } });
      await gtm.flows.take(wake?.id ?? 0, { key: "1", by: "Codex", ms: 60_000 });
      await gtm.flows.handBack(wake?.id ?? 0, "1", { says: "done" });
      await gtm.outcomes.record({ product: Q, asset: null, ref: refOfItem(item?.id ?? 0), kind, value: 1, currency: null, observedAt: TODAY, source: "you", createdBy: "you" });
    }
    const t = (await signals()).find((x) => value(x, "sort") === "cancelled") as Thing;
    expect(value(t, "track")).toBe("Acted on 2 like it: 1 replied, 1 paid");
    expect(t.more).toContain("In your other products: Acted on 2 like it: 1 replied, 1 paid.");
    expect(JSON.stringify(t)).not.toContain("Secret");
    const only: Speaker = { ...agent, reads: [P], speaks: [P], people: [P] };
    expect(value((await signals(only)).find((x) => value(x, "sort") === "cancelled") as Thing, "track")).toBeNull();
  });
  it("is acted on once something was done about it", async () => {
    const t = (await signals()).find((x) => value(x, "sort") === "cancelled") as Thing;
    expect(t.state?.id).toBe("fresh");
    await env.say([{ id: newId(), space: P, is: "did", says: "Wrote to them.", day: TODAY, about: [t.at] }], agent);
    expect((await one(t.at)).state?.id).toBe("acted");
    const old = await file({ sort: "churn-risk", says: "Quiet for a month.", day: ago(40), key: "q" });
    expect(old.was).toBe("kept");
    const last = (await signals()).at(-1);
    expect(last?.state?.id).toBe("stale");
  });
});

describe("from a terminal", () => {
  const run = async (args: string[], harness: string | null = "Claude Code") => {
    const out: string[] = [];
    const code = await terminal(gtm, "signal", args, { out: (s) => out.push(s), err: (s) => out.push(s), stdin: () => Promise.resolve(""), harness, here: P, typing: false });
    return { code, out: out.join("\n") };
  };
  it("files it with what was given", async () => {
    const r = await run(["Stopped the team plan", "--sort", "cancelled", "--from", "Paddle", "--who", "cus_9", "--ref", "f3", "--key", "s9", "--url", "https://pay.example/9", "--fact", "plan=team", "--fact", "rooms=3", "--fact", "trial=false"]);
    expect(r).toMatchObject({ code: 0 });
    expect((await readSignals(gtm, P)).find((s) => s.who === "cus_9")).toMatchObject({ from: "Paddle", ref: "f3", proven: "linked", facts: { plan: "team", rooms: 3, trial: false } });
  });
  it("says what's missing, and why it was refused", async () => {
    expect((await run(["Stopped"])).out).toContain("--sort");
    expect((await run(["Paid $5", "--sort", "payment"])).out).toContain("own way in");
  });
});
