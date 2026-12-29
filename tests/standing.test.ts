// What docs/adr/0037 lets an agent do on its own, and what it still can't: money it says came in, a yes
// given ahead, the acts beside work and code, and what one product learned reaching another.

import { chmodSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { codexArgs, createCodexRunner } from "../src/canvas/codex.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { pickRunner, RUNNERS } from "../src/canvas/runners.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import { recordAsAgent } from "../src/env/money.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("fixtures/strelva", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "tract-standing-"));
const TODAY = localDay();
const LATER = addDays(TODAY, 30);
let gtm: Gtm;
let env: Env;
let person: Speaker;
let key: CryptoKey;
const ran: string[] = [];
const runner = { name: "Claude", run: async (r: { asked: string }) => void ran.push(r.asked), stop: () => undefined } as unknown as AgentRunner;
const agent = (name: string): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null });
const codex = agent("Codex");
const say = async (from: Speaker, s: Record<string, unknown>): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space: "one", ...s }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const want = (from: Speaker, act: string, input: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => say(from, { is: "want", act, input, ...more });
const answer = async (r: Receipt, yes = true): Promise<Receipt> => {
  if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
  const a = { to: r.at, yes, digest: r.digest };
  return say(person, { space: r.at.split("/")[0], is: "answer", ...a, signed: await signAnswer(key, a) });
};
const work = (from: Speaker) => want(from, "work", { ask: "This week's search" });

beforeAll(async () => {
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  for (const p of ["one", "two"]) {
    cpSync(FIXTURE, join(root, p), { recursive: true });
    const f = join(root, p, "strelva.tract");
    writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${p}`));
    await gtm.truth.register(join(root, p));
  }
  env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  key = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
});
afterAll(async () => {
  await gtm.close();
  rmSync(root, { recursive: true, force: true });
});

describe("a yes given ahead", () => {
  it("holds for the agent it was given to, up to its limit, and stops when a person stops it", async () => {
    await answer(await want(codex, "allow", { act: "work", times: 2, per: "day", until: LATER }));
    expect([(await work(codex)).was, (await work(codex)).was]).toEqual(["done", "done"]);
    expect((await work(codex)).was).toBe("waiting");
    expect((await work(agent("Cursor"))).was).toBe("waiting");
    // A looser one replaces it; stopping it ends both.
    await answer(await want(codex, "allow", { act: "work", times: 9, per: "day", until: LATER }));
    expect((await work(codex)).was).toBe("done");
    // The product never asks a person to type an act's name, and the yes itself offers to stop.
    expect((await env.look({ at: "one" }, person)).thing?.can?.map((c) => c.act)).not.toContain("allow");
    const given = (await env.look({ at: "one", kind: "said", where: [{ field: "act", is: "allow" }] }, person)).groups[0]?.things[0];
    const stop = given && (await env.look({ at: given.at }, person)).thing?.can?.[0];
    expect(stop).toMatchObject({ act: "stop-allowing", input: { properties: { act: { enum: ["work"], default: "work" } } } });
    await answer(await want(person, "stop-allowing", { act: "work" }, { on: given?.at }));
    expect((await work(codex)).was).toBe("waiting");
  });
  it("is used up once when two Coforks ask under it at the same time", async () => {
    const racer = agent("Racer");
    await answer(await want(racer, "allow", { act: "work", times: 1, per: "day", until: LATER }));
    const other = createEnv(gtm, { runner: () => runner });
    const ask = () => ({ id: newId(), space: "one", is: "want", act: "work", input: { ask: "This week's search" } });
    const got = (await Promise.all([env, other, env, other].map((e) => e.say([ask()], racer)))).flat().map((r) => r.was);
    expect(got.sort()).toEqual(["done", "waiting", "waiting", "waiting"]);
  });
  it("never starts by itself: a no, or no answer, allows nothing", async () => {
    const r = await want(codex, "allow", { act: "code", times: 5, per: "week", until: LATER });
    const code = () => want(codex, "code", { title: "Fix it", change: "The button" });
    expect((await code()).was).toBe("waiting");
    await answer(r, false);
    expect((await code()).was).toBe("waiting");
  });
  it("can't be asked for over what a person reads each time, for a day that's gone, or for nothing", async () => {
    for (const act of ["allow", "stop-allowing", "result", "predict", "bet"]) expect(await want(codex, "allow", { act, times: 1, per: "day", until: LATER })).toMatchObject({ was: "refused", code: "not_allowed" });
    expect((await want(codex, "allow", { act: "work", times: 1, per: "day", until: addDays(TODAY, -1) })).was).toBe("refused");
    expect((await want(codex, "allow", { act: "nobody.example/does", times: 1, per: "day", until: LATER })).was).toBe("refused");
  });
  it("covers what a pack does, until the pack is put in again", async () => {
    const pack = { id: "calls.example", version: "1", name: "Calls", says: "Calls people.", acts: [{ id: "calls.example/call", label: "Call the lead", then: "It calls them.", undo: null }] };
    const add = async () => answer(await say(codex, { space: "~", is: "want", act: "pack", input: { pack } }));
    await add();
    await answer(await want(codex, "allow", { act: "calls.example/call", times: 3, per: "day", until: LATER }));
    expect(await want(codex, "calls.example/call")).toMatchObject({ was: "done", says: expect.stringMatching(/can go ahead/) });
    await add();
    expect((await want(codex, "calls.example/call")).was).toBe("waiting");
  });
});

describe("money an agent says came in", () => {
  const pay = { product: "two", ref: "launch", kind: "payment" as const, value: 49, currency: "USD", observedAt: TODAY, source: "Stripe", createdBy: "Codex" };
  const earned = async () => (await gtm.results("two")).outcomes.reduce((n, o) => n + o.value, 0);
  const session = (id: string, more: Record<string, unknown> = {}) => JSON.stringify({ data: [{ id, object: "checkout.session", payment_status: "paid", livemode: true, client_reference_id: "launch", currency: "usd", amount_total: 4900, created: Date.parse(`${TODAY}T12:00:00Z`) / 1000, ...more }] });

  it("counts once Stripe itself shows it, whole and really paid, and not before", async () => {
    await gtm.assets.save("two", "launch", { kind: "post", title: "", body: "It's out" });
    expect((await recordAsAgent(gtm, codex, { ...pay, sourceRef: "cs_a" })).outcome).toBeNull();
    for (const wrong of [{ amount_total: 4901 }, { payment_status: "unpaid" }, { livemode: false }, { client_reference_id: "other" }, { currency: "eur" }, { created: 1 }]) await gtm.vouch("two", [session("cs_a", wrong)]);
    await gtm.vouch("two", [session("cs_b"), "cs_a 4900 usd paid"]);
    expect(await earned()).toBe(0);
    expect(await gtm.vouch("two", [`<<untrusted>>\n${session("cs_a")}\n<<end>>`])).toEqual({ counted: 1, waiting: 0 });
    expect(await earned()).toBe(49);
    expect(await gtm.vouch("two", [session("cs_a")])).toEqual({ counted: 0, waiting: 0 });
  });
  it("is asked about once, whoever tells of it, and a no stays a no", async () => {
    const first = await recordAsAgent(gtm, codex, { ...pay, sourceRef: "cs_c" });
    expect((await recordAsAgent(gtm, agent("Cursor"), { ...pay, sourceRef: "cs_c" })).waiting).toBe(first.waiting);
    await expect(recordAsAgent(gtm, codex, { ...pay, value: 50, sourceRef: "cs_c" })).rejects.toThrow(/other details/);
    const t = (await env.look({ at: first.waiting ?? "" }, person)).thing;
    if (!t?.waits) throw new Error("not waiting");
    await answer({ id: "", was: "waiting", at: t.at, plan: t.waits.plan, digest: t.waits.digest }, false);
    await expect(recordAsAgent(gtm, codex, { ...pay, sourceRef: "cs_c" })).rejects.toThrow(/didn't happen/);
    expect(await earned()).toBe(49);
  });
  it("is one ask when two agents tell of it in the same moment", async () => {
    const both = await Promise.all([codex, agent("Cursor"), agent("Amp")].map((a) => recordAsAgent(gtm, a, { ...pay, sourceRef: "cs_d" })));
    expect(new Set(both.map((b) => b.waiting)).size).toBe(1);
    const waits = (await env.look({ at: "two", kind: "waiting" }, person)).groups[0]?.things ?? [];
    expect(waits.filter((t) => t.asks?.input?.source_ref === "cs_d")).toHaveLength(1);
  });
  it("shows beside what agents cost", async () => {
    const run = await gtm.activity.beginRun("two", "Codex", "Outside work");
    await gtm.activity.endRun(run, 0.37);
    const values = (await env.look({ at: "two" }, codex)).thing?.values ?? [];
    expect(values.map((v) => [v.label, v.value])).toEqual([["Spent on agents", 0.37], ["Earned", 49]]);
    // Money isn't a reading: the product still says it isn't being read.
    expect((await env.look({ kind: "product" }, codex)).thing?.says).toMatch(/No numbers yet/);
  });
});

describe("the acts beside work and code", () => {
  it("runs a test of a buyer from the first word to what came back, with a person at the prediction", async () => {
    expect((await want(codex, "branch", { name: "Shops", buyer: "Corner shops", price: "$9", find: "shops that lose orders" })).was).toBe("refused");
    expect((await want(codex, "branch", { name: "Shops", buyer: "Corner shops", find: "shops that lose orders" })).was).toBe("done");
    const on = "one/version/shops";
    const guess = await want(codex, "predict", { says: "They'll pay", pass: "3 pay", by: LATER }, { on });
    expect(guess.was).toBe("waiting");
    await answer(guess);
    expect((await want(codex, "draft", { id: "shop-post", kind: "post", body: "Do you lose orders?" }, { on })).was).toBe("done");
    expect((await want(codex, "result", { ref: "shop-post", kind: "signup", value: 2, on: TODAY, source: "Test" })).was).toBe("done");
    const b = (await gtm.branches("one")).find((x) => x.id === "shops");
    expect(b).toMatchObject({ prediction: { pass: "3 pay" }, results: { signup: 2 } });
    expect((await want(codex, "rename", { name: "Corner shops" }, { on })).was).toBe("done");
    // Nobody approved those words, so they can't go out, and main can't be dropped.
    expect(await want(codex, "publish", { how: "sent" }, { on: "one/copy/shop-post" })).toMatchObject({ was: "refused", code: "not_allowed" });
    const main = (await gtm.branches("one")).find((x) => x.main);
    expect((await want(codex, "drop-version", {}, { on: `one/version/${main?.id ?? ""}` })).was).toBe("refused");
    await answer(await want(codex, "drop-version", {}, { on }));
    expect((await gtm.branches("one")).some((x) => x.id === "shops")).toBe(false);
  });
  it("keeps to its own product's finds", async () => {
    const { signal } = await gtm.signal.addSignal({ product: "two", kind: "person", title: "Loses orders", evidence: "We lose orders", sourceUrl: "https://forum.example/9" });
    expect(await want(codex, "dismiss-finds", { signals: [signal.id], reason: "not a fit" })).toMatchObject({ was: "refused", code: "not_found" });
    expect((await gtm.signal.signal(signal.id)).status).toBe("open");
    expect((await want(codex, "dismiss-finds", { signals: [signal.id], reason: "not a fit" }, { space: "two" })).was).toBe("done");
    expect((await want(codex, "reopen-find", { signal: signal.id }, { space: "two" })).was).toBe("done");
    expect((await gtm.signal.signal(signal.id)).status).toBe("open");
  });
  it("changes only what's named in the bet, and says all of it first", async () => {
    await answer(await want(codex, "bet", { says: "Shops pay", primary: "Payments", pass: "5 pay", by: LATER }));
    const r = await want(codex, "bet", { stage: "killed", why: "Nobody paid" });
    expect(r).toMatchObject({ was: "waiting", plan: { shows: expect.stringMatching(/killed[\s\S]*Nobody paid/) } });
    await answer(r);
    expect((await gtm.truth.offer("one")).bet).toMatchObject({ stage: "killed", says: "Shops pay", test: { pass: "5 pay", by: LATER } });
  });
  it("lists every one of them, with where and how", async () => {
    const g = (await env.look({ at: "~", kind: "act", limit: 100 }, codex)).groups[0];
    expect(g?.things.find((t) => t.name === "Write its prediction")?.more?.join(" ")).toMatch(/"predict", on a version.*each time.*"pass"/);
  });
});

describe("what one product learned", () => {
  it("reaches another, closest first, and only for who may read it", async () => {
    await say(codex, { is: "think", says: "The office kettle is loud", about: "one" });
    await say(codex, { is: "think", says: "Landlords answer a text and never an email", about: "one" });
    const { lessonsFor } = await import("../src/env/lessons.ts");
    expect((await lessonsFor(gtm, "two", "Reach a landlord"))[0]).toMatchObject({ space: "one", says: expect.stringMatching(/^Landlords/), fit: 1 });
    const own: Speaker = { ...codex, reads: ["two"], speaks: ["two"], people: ["two"] };
    expect(JSON.stringify(await env.look({ at: "two" }, own))).not.toContain("Landlords answer");
    expect(JSON.stringify(await env.look({ at: "two" }, codex))).toContain("Landlords answer");
  });
});

describe("Cofork's own work on Codex", () => {
  // Stands in for the Codex program: reads what it's asked and answers as `codex exec --json` does.
  const fake = (body: string): string => {
    const f = join(root, `codex-${newId()}`);
    writeFileSync(f, `#!${process.execPath}\nif (process.argv.includes("--version")) { console.log("codex 0"); process.exit(0); }\nlet asked = ""; process.stdin.on("data", (d) => (asked += d)).on("end", () => { const say = (e) => console.log(JSON.stringify(e));\n${body}\n});\n`);
    chmodSync(f, 0o755);
    return f;
  };
  const run = async (bin: string, o: { limitMs?: number } = {}) => {
    const r = createCodexRunner(gtm.requests, { dir: root, sqlite: "" }, { bin, budget: gtm.budget, budgetUsd: 0.5, ...o });
    if (!r) throw new Error("no runner");
    const q = await gtm.requests.file("one", [], `Look into it ${newId()}`);
    await r.run(q, root);
    await expect.poll(async () => (await gtm.requests.get(q.id)).status, { timeout: 15_000 }).not.toBe("running");
    return gtm.requests.get(q.id);
  };
  it("answers a request, and charges the day its whole share since Codex gives no cost", async () => {
    const before = (await gtm.budget.today()).spent;
    const r = await run(fake(`say({ type: "item.started", item: { type: "mcp_tool_call", tool: "get_offer" } }); say({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify({ answer: asked.includes('agent "claude"') ? "wrong name" : "Three landlords.", changed: [] }) } });`));
    expect(r).toMatchObject({ status: "done", response: "Three landlords.", agent: "codex", costUsd: null, steps: ["get offer"] });
    expect((await gtm.budget.today()).spent - before).toBeCloseTo(0.5);
  });
  it("says why when it can't, or takes too long", async () => {
    expect(await run(fake(`say({ type: "turn.failed", error: { message: "Usage limit reached" } }); process.exit(1);`))).toMatchObject({ status: "failed", response: "Usage limit reached" });
    expect(await run(fake("setInterval(() => {}, 1000);"), { limitMs: 300 })).toMatchObject({ status: "failed", response: expect.stringMatching(/too long/) });
  });
  it("gets Cofork's tools and the web, and no way onto this computer", () => {
    const a = codexArgs({ cwd: "/x", schema: "/x/s.json", env: { TRACT_PRODUCT: "one" } });
    const off = a.flatMap((x, i) => (a[i - 1] === "--disable" ? [x] : []));
    expect(off).toEqual(expect.arrayContaining(["shell_tool", "unified_exec", "apps", "plugins", "hooks", "browser_use", "computer_use"]));
    expect(a[a.indexOf("--sandbox") + 1]).toBe("read-only");
    expect(a.find((x) => x.includes("enabled_tools"))).not.toMatch(/record_outcome|approve/);
  });
  it("holds a board run's say to asking for a code change", async () => {
    const r = await run(fake(`say({ type: "item.completed", item: { type: "agent_message", text: JSON.stringify({ answer: process.argv.find((a) => a.startsWith("mcp_servers.cofork.env=")), changed: [] }) } });`));
    expect(r.response).toContain('TRACT_SAYS="code,build-ask"');
  });
  it("is picked by name, or when it's the only one here", () => {
    const place = { requests: gtm.requests, connectors: gtm.connectors, store: { dir: root, sqlite: "" } };
    const bin = fake("");
    expect(Object.keys(RUNNERS)).toEqual(["claude", "codex"]);
    expect(pickRunner({ ...place, env: { TRACT_AGENT: "codex", TRACT_CODEX: bin } })?.name).toBe("codex");
    expect(pickRunner({ ...place, env: { TRACT_CLAUDE: "not-here", TRACT_CODEX: bin } })?.name).toBe("codex");
    expect(pickRunner({ ...place, env: { TRACT_CLAUDE: "not-here" } })).toBeNull();
    expect(() => pickRunner({ ...place, env: { TRACT_AGENT: "hal" } })).toThrow(/claude or codex/);
  });
});
