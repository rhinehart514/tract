// The protocol (src/protocol, src/env): the rules a client can count on and an agent can't get round.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import type { Reading } from "../src/core/record.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { createClient, newId, type Client } from "../src/protocol/client.ts";
import { canonical, makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt, Statement } from "../src/protocol/types.ts";
import { tell } from "../src/protocol/words.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";
import { startRepo } from "../src/truth/start.ts";
import { kitshop } from "./kitshop.ts";

const TODAY = localDay();
const ago = (n: number) => addDays(TODAY, -n);
const HOST = "kitshop.example";
let gtm: Gtm;
let env: Env;
let P: string;
let dir: string;
const ran: string[] = [];
const runner = { name: "Claude", run: async (r: { asked: string }) => void ran.push(r.asked), stop: () => undefined } as unknown as AgentRunner;

const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
const other: Speaker = { ...agent, key: "2", who: { name: "Citewatch", is: "source" } };
let person: Speaker;
let sign: CryptoKey;

type Loose = Statement extends infer T ? (T extends Statement ? Omit<T, "id" | "space"> & { id?: string; space?: string } : never) : never;
const one = async (from: Speaker, s: Loose): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space: P, ...s }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const yes = async (r: Receipt, word = true, from = person): Promise<Receipt> => {
  if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
  const a = { to: r.at, yes: word, digest: r.digest };
  return one(from, { is: "answer", ...a, signed: await signAnswer(sign, a), space: r.at.split("/")[0] ?? "" });
};
const wobble = (n: number) => 1 + 0.06 * Math.sin(n * 2.4);

beforeAll(async () => {
  ({ dir } = kitshop());
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  P = "kitshop";
  await gtm.truth.register(dir);
  const arch = await gtm.truth.architecture(P);
  await gtm.truth.saveProduction(P, { ...arch, nodes: [...arch.nodes, ...["home", "price"].map((id) => ({ id, kind: "surface" as const, surface: "human" as const, label: id, status: "live" as const, url: `https://${HOST}/${id}` }))] });
  env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  sign = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
});
afterAll(() => gtm.close());

describe("what's said is kept as it was said", () => {
  it("keeps a statement once, and refuses other words under its id", async () => {
    const s = { id: "a1", is: "think", says: "The price is hard to find.", about: P } as const;
    expect((await one(agent, s)).was).toBe("kept");
    expect((await one(agent, s)).was).toBe("had");
    expect(await one(agent, { ...s, says: "The price is easy to find." })).toMatchObject({ was: "refused", code: "same_id" });
    // Someone else's ids are their own.
    expect((await one(other, { ...s, says: "Mine" })).was).toBe("kept");
  });
  it("can't be changed, even from inside", async () => {
    await expect(gtm.store.run("update env_statements set body = '{}'")).rejects.toThrow(/stays as it was/);
    await expect(gtm.store.run("delete from env_statements")).rejects.toThrow(/stays as it was/);
  });
  it("is taken back only by whoever said it", async () => {
    const r = await one(agent, { is: "think", says: "Wrong thought", about: P });
    if (r.was !== "kept") throw new Error("no");
    expect(await one(other, { is: "unsay", of: r.at })).toMatchObject({ was: "refused", code: "not_allowed" });
    expect((await one(agent, { is: "unsay", of: r.at })).was).toBe("kept");
    const said = await env.look({ at: P, kind: "said", text: "Wrong thought" }, agent);
    expect(said.groups[0]?.total).toBe(0);
    expect((await env.look({ at: r.at }, agent)).thing?.state?.id).toBe("unsaid");
  });
  it("says who spoke from their key, never from what they claim", async () => {
    expect(await one(agent, { is: "think", says: "x", about: P, by: { name: "You", is: "person" } } as never)).toMatchObject({ was: "refused", code: "invalid" });
  });
});

describe("a yes is a person's, once, to exactly what they read", () => {
  it("waits, whoever asks", async () => {
    expect((await one(agent, { is: "want", act: "work", input: { ask: "Find why search fell" } })).was).toBe("waiting");
    expect((await one(person, { is: "want", act: "work", input: { ask: "Find why search fell, please" } })).was).toBe("waiting");
    expect(ran).toEqual([]);
  });
  it("isn't an agent's to give, or anyone's without the key", async () => {
    const w = await one(agent, { is: "want", act: "work", input: { ask: "Spend some money" } });
    expect(await yes(w, true, agent)).toMatchObject({ was: "refused", code: "not_allowed" });
    if (w.was !== "waiting") throw new Error("no");
    expect(await one(person, { is: "answer", to: w.at, yes: true, digest: w.digest, signed: "bm90aGluZw==" })).toMatchObject({ was: "refused", code: "not_allowed" });
    // A signed no can't be turned into a yes.
    const no = await signAnswer(sign, { to: w.at, yes: false, digest: w.digest });
    expect(await one(person, { is: "answer", to: w.at, yes: true, digest: w.digest, signed: no })).toMatchObject({ was: "refused", code: "not_allowed" });
    expect(ran).toEqual([]);
  });
  it("happens once", async () => {
    const w = await one(agent, { is: "want", act: "work", input: { ask: "Look at the price page" } });
    const both = await Promise.all([yes(w), yes(w)]);
    expect(both.map((r) => r.was).sort()).toEqual(["done", "refused"]);
    expect(ran).toEqual(["Look at the price page"]);
  });
  it("doesn't cover a plan that isn't the one that was read", async () => {
    const w = await one(agent, { is: "want", act: "work", input: { ask: "One thing" } });
    expect((await yes({ ...w, digest: "sha256:other" } as Receipt)).was).toBe("stale");
  });
  it("does nothing on a no", async () => {
    const n = ran.length;
    expect(await yes(await one(agent, { is: "want", act: "work", input: { ask: "Nope" } }), false)).toMatchObject({ was: "done" });
    expect(ran.length).toBe(n);
  });
  it("refuses an act it doesn't know, or an input that doesn't fit", async () => {
    expect(await one(agent, { is: "want", act: "send", input: {} })).toMatchObject({ was: "refused", code: "not_found" });
    expect(await one(agent, { is: "want", act: "work", input: { task: "x" } })).toMatchObject({ was: "refused", code: "invalid" });
  });
  it("says so when what was read has changed since", async () => {
    expect((await one(agent, { is: "want", act: "work", on: P, read: "old", input: { ask: "x" } })).was).toBe("stale");
  });
  it("covers what Tract already had waiting", async () => {
    await gtm.truth.propose(P, "rule", { scope: "global", kind: "note", value: "Say the price first." }, "People ask for it", "Codex");
    const seen = await env.look({ at: P, kind: "waiting", text: "price first" }, person);
    const t = seen.groups[0]?.things.find((x) => x.waits);
    if (!t?.waits) throw new Error("nothing waits");
    const a = { to: t.at, yes: true, digest: t.waits.digest };
    expect((await one(person, { is: "answer", ...a, signed: await signAnswer(sign, a) })).was).toBe("done");
    expect(await one(person, { is: "answer", ...a, signed: await signAnswer(sign, a) })).toMatchObject({ was: "refused", code: "already_answered" });
  });
  it("settles what was waiting once, however many answers come at the same moment", async () => {
    await gtm.truth.propose(P, "rule", { scope: "global", kind: "note", value: "Name the maker early." }, "People ask who made it", "Codex");
    const t = (await env.look({ at: P, kind: "waiting", text: "name the maker" }, person)).groups[0]?.things.find((x) => x.waits);
    if (!t?.waits) throw new Error("nothing waits");
    const a = { to: t.at, yes: true, digest: t.waits.digest };
    const b = { ...a, yes: false };
    const same = { is: "answer" as const, id: newId(), ...a, signed: await signAnswer(sign, a) };
    const rs = await Promise.all([one(person, same), one(person, same), one(person, { is: "answer", ...b, signed: await signAnswer(sign, b) })]);
    expect(rs.map((r) => r.was)).toEqual(["done", "had", "refused"]);
  });
  it("gives back all of a long quote", async () => {
    const text = `${"They asked about shipping. ".repeat(40)}The end.`;
    const r = await one(agent, { is: "saw", from: "a forum", words: { text, url: "https://forum.example/1" } });
    if (r.was !== "kept") throw new Error(JSON.stringify(r));
    const t = (await env.look({ at: r.at }, agent)).thing;
    expect(t?.more?.join("")).toContain(text);
    expect(t?.name.length).toBeLessThanOrEqual(140);
  });
  it("shows who copy goes to only to those who may see its people", async () => {
    await gtm.assets.suggest(P, "note-dana", { kind: "email", title: "A note to Dana", body: "Would a kit help?", to: "dana@buyer.example", why: "She asked", by: "Codex" });
    const seen = async (from: Speaker) => JSON.stringify([await env.look({ kind: "waiting", limit: 200 }, from), await env.look({ at: P }, from)]);
    expect(await seen(agent)).toContain("dana@buyer.example");
    expect(await seen({ ...agent, people: [] })).not.toMatch(/dana/i);
  });
});

describe("nobody grades their own work", () => {
  const pages = (metric: string, at: (n: number, page: string) => number): Reading[] => ["/rest", "/a"].flatMap((about) => Array.from({ length: 60 }, (_, i) => ({ site: HOST, source: "Google search", metric, about, day: ago(60 - i), value: Math.round(at(i, about) * wobble(i)) })));
  const change = async (id: string) => (await env.look({ at: `${P}/change/${id}` }, agent)).thing;
  const page = (p: string) => `${P}/page/${encodeURIComponent(p)}`;
  it("judges a change written down on the day, and not one written down once the numbers were in", async () => {
    await gtm.record.read(pages("views", (i, p) => (p === "/rest" ? 200 : i < 30 ? 50 : 140)));
    const r = await one(agent, { is: "did", says: "Put the price first", day: ago(30), about: [page("/a")] });
    if (r.was !== "kept") throw new Error(JSON.stringify(r));
    const t = await change(`s${r.at.split("/").pop() ?? ""}`);
    expect(t?.state?.id).toBe("late");
    expect(t?.more?.join(" ")).toMatch(/after its numbers could be seen/);
  });
  it("shows numbers anyone files, and judges only by ones a person trusted", async () => {
    const pack = { id: "citewatch.example", version: "1", name: "Citewatch", says: "Counts how often AI answers name the product.", metrics: [{ id: "citewatch.example/citations", one: "citation", many: "citations", good: "up", adds: "sum" }], acts: [{ id: "citewatch.example/recheck", label: "Ask the 40 questions again", then: "It asks them today.", undo: null }] };
    const numbers = Array.from({ length: 40 }, (_, i) => ({ metric: "citewatch.example/citations", day: ago(40 - i), value: 30 }));
    expect((await one(other, { is: "saw", from: "40 questions", numbers })).was).toBe("kept");
    const line = async () => (await env.look({ at: P }, agent)).thing?.series?.find((s) => s.metric.includes("citations"));
    expect((await line())?.judged).toBe(false);
    const w = await one(other, { is: "want", act: "pack", input: { pack, judge: true }, space: "~" });
    expect((await yes(w)).was).toBe("done");
    expect((await line())?.judged).toBe(true);
    // Its numbers are its maker's to file: another key's are only shown.
    await one(agent, { is: "saw", from: "me", numbers: [{ metric: "citewatch.example/citations", day: ago(1), value: 9999 }] });
    expect((await env.look({ at: P }, agent)).thing?.series?.filter((s) => s.judged && s.days.some((d) => d[1] === 9999))).toEqual([]);

    // Its act waits for a yes, then it does it itself and says so.
    const ask = await one(agent, { is: "want", act: "citewatch.example/recheck", on: P });
    if (ask.was !== "waiting") throw new Error(JSON.stringify(ask));
    const done = { is: "did", says: "Asked all 40 again", day: TODAY, for: ask.at } as const;
    expect(await one(other, done)).toMatchObject({ was: "refused", code: "not_allowed" });
    await yes(ask);
    expect((await env.look({ at: ask.at }, other)).thing?.state?.id).toBe("approved");
    expect(await one(agent, done)).toMatchObject({ was: "refused", code: "not_allowed" });
    expect((await one(other, done)).was).toBe("kept");
    expect((await env.look({ at: ask.at }, other)).thing).toMatchObject({ state: { id: "done" }, says: "Asked all 40 again" });

    // It's the pack's own number however it's worked out, and doing what was asked isn't a change to the product.
    expect((await line())?.metric).toBe("citewatch.example/citations");
    const whole = (await env.look({ at: P }, agent)).thing;
    expect(whole?.values?.length).toBeGreaterThan(0);
    for (const v of whole?.values ?? []) expect(whole?.series?.map((s) => s.label)).toContain(v.label);
    const changes = async () => (await env.look({ at: P, kind: "change" }, agent)).groups[0]?.things.map((t) => [t.name, t.state?.id]) ?? [];
    expect(JSON.stringify(await changes())).not.toContain("Asked all 40 again");

    // What couldn't be done says so, and why. What was asked for goes with it as data.
    const again = await one(agent, { is: "want", act: "citewatch.example/recheck", on: P });
    if (again.was !== "waiting") throw new Error(JSON.stringify(again));
    expect(await one(other, { ...done, for: again.at, failed: true })).toMatchObject({ was: "refused" });
    await yes(again);
    expect((await env.look({ at: P, kind: "said", where: [{ field: "act", is: "citewatch.example/recheck" }, { field: "state", is: "approved" }] }, other)).groups[0]?.things.map((t) => t.asks)).toEqual([{ act: "citewatch.example/recheck", on: P, input: {} }]);
    await one(other, { ...done, says: "The key ran out", for: again.at, failed: true });
    expect((await env.look({ at: again.at }, agent)).thing).toMatchObject({ state: { id: "failed", tone: "bad" }, says: "The key ran out" });
    const left = await one(agent, { is: "want", act: "citewatch.example/recheck" });
    if (left.was !== "waiting") throw new Error(JSON.stringify(left));
    await yes(left);

    // Something done on no page is listed, and nobody pretends to know what it did.
    await one(agent, { is: "did", says: "Raised the price", day: TODAY });
    expect(await changes()).toContainEqual(["Raised the price", "unknown"]);

    // Out it goes, and its numbers stop counting at once.
    await yes(await one(person, { is: "want", act: "drop-pack", input: { id: pack.id }, space: "~" }));
    expect((await line())?.judged).toBe(false);
    expect((await env.look({ at: left.at }, agent)).thing?.state?.id).toBe("gone");

    // Trusted to judge, with nothing that can: it doesn't say it does.
    const latest = { ...pack, metrics: [{ ...pack.metrics[0], adds: "latest" }] };
    await yes(await one(other, { is: "want", act: "pack", input: { pack: latest, judge: true }, space: "~" }));
    expect((await env.look({ at: "~", kind: "pack" }, agent)).groups[0]?.things[0]?.state?.id).toBe("shown");
  });
});

describe("looking", () => {
  it("pages through everything without skipping or repeating", async () => {
    const all = await env.look({ at: P, kind: "said", limit: 200 }, agent);
    const got: string[] = [];
    let after: string | undefined;
    do {
      const s = await env.look({ at: P, kind: "said", limit: 3, ...(after ? { after } : {}) }, agent);
      got.push(...(s.groups[0]?.things.map((t) => t.at) ?? []));
      // Said while someone is reading: it lands on a page they've passed.
      if (got.length === 3) await one(agent, { is: "think", says: "In the middle", about: P });
      after = s.groups[0]?.more ?? undefined;
    } while (after);
    expect(got).toEqual(all.groups[0]?.things.map((t) => t.at));
  });
  it("answers a wait as soon as something changes", async () => {
    const was = await env.look({ at: P }, agent);
    const start = Date.now();
    const next = env.look({ at: P, unless: was.version, wait: 20 }, agent);
    await new Promise((r) => setTimeout(r, 100));
    await one(agent, { is: "think", says: "Something new", about: P });
    expect((await next).thing).not.toBeNull();
    expect(Date.now() - start).toBeLessThan(5000);
    const now = await env.look({ at: P }, agent);
    expect((await env.look({ at: P, unless: now.version, wait: 0 }, agent)).thing).toBeNull();
  });
  it("keeps a product from a key that isn't for it, without saying it's there", async () => {
    const stranger: Speaker = { ...agent, key: "9", reads: ["else"], speaks: ["else"], people: ["else"] };
    expect((await env.look({}, stranger)).groups).toEqual([]);
    await expect(env.look({ at: P }, stranger)).rejects.toThrow(/no .* here/);
    expect(await one(stranger, { is: "think", says: "x", about: P })).toMatchObject({ was: "refused", code: "not_found" });
  });
  it("can be told in words, with nothing only a picture says", async () => {
    const words = tell(await env.look({ at: P }, agent), { addresses: true });
    expect(words).toMatch(/Search views, .* a day in the first week/);
    expect(words).toContain(`[${P}/`);
    expect(words).not.toMatch(/undefined|NaN|\[object/);
  });
});

describe("over HTTP", () => {
  let client: Client;
  const at = (token: string, key?: CryptoKey) => {
    const app = createApp(gtm, runner);
    return createClient({ url: "http://127.0.0.1/tract/v0", token, ...(key ? { key } : {}), fetch: ((u: string, i: RequestInit) => app.request(u, i)) as typeof fetch });
  };
  it("needs a key, and a page's key can answer", async () => {
    await expect(at("nope").look()).rejects.toMatchObject({ status: 401 });
    const app = createApp(gtm, runner);
    const k = await makeKey();
    const r = await app.request("http://127.0.0.1/api/key", { method: "POST", headers: { host: "127.0.0.1", "content-type": "application/json" }, body: JSON.stringify({ public: k.public }) });
    client = at(((await r.json()) as { token: string }).token, k.key.privateKey);
    const [w] = await client.say({ id: "h1", space: P, is: "want", act: "work", input: { ask: "Over the wire" } });
    if (w?.was !== "waiting") throw new Error("not waiting");
    expect((await client.answer({ space: P, at: w.at, digest: w.digest }, true)).was).toBe("done");
    expect(ran).toContain("Over the wire");
  });
  it("turns a page's key to a new private half: the old one is shut out, and what was said stays its own", async () => {
    const app = createApp(gtm, runner);
    const ask = async (was?: string) => {
      const k = await makeKey();
      const r = await app.request("http://127.0.0.1/api/key", { method: "POST", headers: { host: "127.0.0.1", "content-type": "application/json" }, body: JSON.stringify({ public: k.public, ...(was ? { was } : {}) }) });
      return { token: ((await r.json()) as { token: string }).token, key: k.key.privateKey };
    };
    const count = async () => (await gtm.statements.keys()).length;
    const first = await ask();
    const had = await count();
    const second = await ask(first.token);
    expect(await count()).toBe(had);
    await expect(at(first.token, first.key).look()).rejects.toMatchObject({ status: 401 });
    const c = at(second.token, second.key);
    const [w] = await c.say({ id: "turn1", space: P, is: "want", act: "work", input: { ask: "After the turn" } });
    if (w?.was !== "waiting") throw new Error("not waiting");
    expect((await c.answer({ space: P, at: w.at, digest: w.digest }, true)).was).toBe("done");
    // An agent's token, or one nobody has, turns nothing: it's a new key like any other.
    const agent = await gtm.statements.addKey({ name: "x", is: "agent" });
    await ask(agent.token);
    await ask("tract_nobody");
    expect(await count()).toBe(had + 3);
    await expect(at(agent.token).look()).resolves.toBeTruthy();
  });
  it("answers bad asks with what to do instead", async () => {
    await expect(client.look({ at: `${P}/nonsense/1` })).rejects.toThrow(/There's waiting, goal/);
    const ended = await gtm.statements.addKey({ name: "x", is: "agent" });
    await gtm.statements.endKey(ended.id);
    await expect(at(ended.token).look()).rejects.toMatchObject({ status: 401 });
  });
});

it("writes the same thing the same way whatever order it came in", () => {
  expect(canonical({ b: 1, a: [{ d: undefined, c: "é" }] })).toBe(canonical({ a: [{ c: "é" }], b: 1 }));
});

describe("one product that can't be read", () => {
  it("is shown as that, and doesn't take the others with it", async () => {
    const g = await createGtm(await memoryStore(), () => Promise.resolve([]));
    try {
      await g.truth.register(kitshop().dir);
      const gone = mkdtempSync(join(tmpdir(), "tract-gone-"));
      execFileSync("git", ["init", "-q"], { cwd: gone });
      startRepo(gone, { draft: { name: "Acme", promise: "Boxes in a day.", buyer: "Shops", offer: "Boxes", audiences: [{ id: "shops", who: "Shops" }], claims: [] } });
      await g.truth.register(gone);
      rmSync(gone, { recursive: true, force: true });
      const e = createEnv(g);
      const names = async () => (await e.look({}, agent)).groups.find((x) => x.kind === "product")?.things.map((t) => [t.name, t.state?.id]);
      expect(await names()).toEqual(expect.arrayContaining([["Kitshop", "unread"], [expect.stringMatching(/acme/i), "unreadable"]]));
      expect((await e.look({ kind: "waiting" }, agent)).groups).toHaveLength(1);
    } finally {
      await g.close();
    }
  });
});

describe("several windows on the same thing", () => {
  it("share one read, and nobody is told how it was before they asked", async () => {
    let reads = 0;
    const counted = createEnv({ ...gtm, truth: { ...gtm.truth, list: async () => (reads++, gtm.truth.list()) } });
    const alone = await counted.look({ kind: "said" }, person);
    const each = reads;
    reads = 0;
    const seen = await Promise.all([person, agent, person, agent].map((from) => counted.look({ kind: "said" }, from)));
    expect(reads).toBe(each);
    expect(seen.every((s) => s.version === alone.version)).toBe(true);
    // Asked while an earlier read is under way, after something was said: it's in the answer.
    const early = counted.look({ kind: "said" }, person);
    await new Promise((r) => setTimeout(r, 6));
    await one(agent, { is: "think", says: "Said while a read was under way.", about: P });
    const late = await counted.look({ kind: "said" }, person);
    await early;
    expect(JSON.stringify(late.groups)).toContain("Said while a read was under way.");
    // Someone who may see less never gets their answer.
    const [all, none] = await Promise.all([counted.look({}, person), counted.look({}, { ...agent, reads: [] })]);
    expect(all.groups.some((g) => g.kind === "product")).toBe(true);
    expect(JSON.stringify(none)).not.toContain(P);
  });
});
