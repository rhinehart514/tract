// Is src/protocol/README.md enough to build from, and does the suite that checks it catch anything?
// It runs against Tract, against a server written from that page alone (examples/little-server), and
// against that server broken one way at a time.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLittle, serve } from "../examples/little-server/server.ts";
import { createGtm, type Gtm } from "../src/app.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { conform, WRITES, type Checked } from "../src/protocol/conform.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Receipt, Seen, Statement } from "../src/protocol/types.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

type Little = ReturnType<typeof createLittle>;
const URL_ = "http://127.0.0.1/tract/v0";
const checkLittle = async (s: Little, o: { url?: string; space?: string } = {}): Promise<Checked[]> => {
  const k = await makeKey();
  return conform({
    url: o.url ?? URL_, space: o.space ?? "acme",
    token: s.addKey("Mine", "agent"), otherToken: s.addKey("Theirs", "agent"), outsiderToken: s.addKey("Nobody", "agent", { spaces: [] }),
    person: { token: s.addKey("You", "person", { publicKey: k.public }), key: k.key.privateKey },
    ...(o.url ? {} : { fetch: ((u: string, i?: RequestInit) => s.handle(new Request(u, i))) as typeof fetch }),
  });
};
const openTract = async (o: { site: boolean } = { site: true }) => {
  const gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(kitshop().dir);
  const arch = await gtm.truth.architecture("kitshop");
  if (o.site) await gtm.truth.saveProduction("kitshop", { ...arch, nodes: [...arch.nodes, { id: "home", kind: "surface", surface: "human", label: "Home", status: "live", url: "https://kitshop.example/" }] });
  const app = createApp(gtm);
  return { gtm, ask: ((u: string, i?: RequestInit) => app.request(u, i)) as typeof fetch };
};
const failed = (rs: Checked[]) => rs.filter((r) => r.ok !== true).map((r) => `${r.id}: ${r.why}`);

describe("a server written from README.md", () => {
  it("keeps every rule, over HTTP, in under 20 seconds", async () => {
    const little = createLittle();
    const { url, close } = await serve(little, 0, "launch");
    try {
      const start = Date.now();
      const rs = await checkLittle(little, { url });
      expect(failed(rs)).toEqual([]);
      expect(new Set(rs.map((r) => r.id)).size).toBe(rs.length);
      expect(Date.now() - start).toBeLessThan(20_000);
    } finally {
      await close();
    }
  });
  // The notice is what someone decides on before this signs anything on a real server.
  it("writes and signs what the notice says, and nothing else", async () => {
    const s = createLittle();
    const k = await makeKey();
    const acts = new Map<string, string>();
    const yeses: string[] = [];
    let wrote = 0;
    const listen = (async (u: string, i?: RequestInit) => {
      const r = await s.handle(new Request(u, i));
      if (!u.endsWith("/say") || r.status !== 200) return r;
      const { say } = JSON.parse(i?.body as string) as { say: Statement[] };
      for (const [n, x] of ((await r.clone().json()) as { receipts: Receipt[] }).receipts.entries()) {
        const q = say[n];
        if (!q || (x.was !== "kept" && x.was !== "waiting" && x.was !== "done")) continue;
        wrote++;
        expect(q.id).toMatch(/^conform-/);
        if (q.is === "want" && x.was === "waiting") acts.set(x.at, q.act.replace(/^conform-\w+\.example\/.*/, "its own act"));
        if (q.is === "answer" && q.yes) yeses.push(acts.get(q.to) ?? "something it never asked for");
      }
      return r;
    }) as typeof fetch;
    await conform({ url: URL_, space: "acme", token: s.addKey("Mine", "agent"), otherToken: s.addKey("Theirs", "agent"), person: { token: s.addKey("You", "person", { publicKey: k.public }), key: k.key.privateKey }, fetch: listen });
    expect([yeses[0], yeses.at(-1)]).toEqual(["pack", "drop-pack"]);
    expect(new Set(yeses.slice(1, -1))).toEqual(new Set(["its own act"]));
    expect(WRITES).toMatch(/yes to adding the pack, yes to the pack's own act once or more, and yes to dropping the pack/);
    expect(Math.abs(wrote - Number(/about (\d+) statements/.exec(WRITES)?.[1]))).toBeLessThanOrEqual(10);
  });
  // The last two are words its own sentences use.
  it.concurrent.each(["my shop", "café", "a/b", "100%", "%2F", "here", "a"])("keeps every rule with a product called “%s”", async (space) => {
    expect(failed(await checkLittle(createLittle({ [space]: "Shop" }), { space }))).toEqual([]);
  });
  it("says what it couldn't check when it's given one key", async () => {
    const s = createLittle();
    const rs = await conform({ url: URL_, space: "acme", token: s.addKey("Mine", "agent"), fetch: ((u: string, i?: RequestInit) => s.handle(new Request(u, i))) as typeof fetch });
    expect(rs.filter((r) => r.ok === false)).toEqual([]);
    expect(rs.find((r) => r.id === "signature")).toMatchObject({ ok: null, why: "It needs a person's key." });
    expect(rs.filter((r) => r.ok).length).toBeGreaterThan(20);
  });
});

describe("Tract", () => {
  // What it gets wrong today, and how it says so: failing in any other way is news. Take the line out
  // once it's right; its test says when by failing.
  const NOT_YET = new Map<string, [string, RegExp]>([
    ["control", ["a zero byte in an id reaches Postgres, and the whole batch answers 500", /say broke with 500.*0x00/]],
    ["long", ["a pack too deep to write back out answers 500 instead of a receipt", /say broke with 500.*call stack/]],
    ["prototype", ["ACTS[act] finds Object.prototype's own names", /"constructor" is treated as if it were there/]],
    ["real-days", ["Date.parse rolls February 30 over, so it's kept", /2026-02-30 should be refused/]],
    ["three-parts", ["partsOfAddress drops a fourth part, so one thing has many addresses", /answered 200/]],
    ["again-want", ["a want sent again gets `waiting`", /says `waiting`/]],
    ["again-answer", ["an answer sent again is refused", /already_answered/]],
    ["hidden-asks", ["a key for some products can read an ask in ~ by its address", /answered 200, not 404/]],
    ["says-itself", ["a want for an act whose pack is gone has no name", /^\d missing: (want “kitshop\/said\/\d+” has no `name`\. ?)+$/]],
  ]);
  let gtm: Gtm;
  let rs: Checked[];
  beforeAll(async () => {
    const t = await openTract();
    gtm = t.gtm;
    const k = await makeKey();
    const r = await t.ask("http://127.0.0.1/api/key", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ public: k.public }) });
    const key = async (name: string, spaces?: string[]) => (await gtm.statements.addKey({ name, is: "agent", ...(spaces ? { spaces } : {}) })).token;
    rs = await conform({ url: URL_, space: "kitshop", token: await key("Mine"), otherToken: await key("Theirs"), outsiderToken: await key("Nobody", ["else"]), person: { token: ((await r.json()) as { token: string }).token, key: k.key.privateKey }, fetch: t.ask });
  }, 90_000);
  afterAll(() => gtm.close());

  it("keeps every rule but the ones named below", () => {
    expect(failed(rs.filter((r) => !NOT_YET.get(r.id)?.[1].test(r.why)))).toEqual([]);
  });
  it.fails.each([...NOT_YET].map(([id, [why]]) => [id, why]))("%s (not yet: %s)", (id) => {
    expect(failed(rs.filter((r) => r.id === id))).toEqual([]);
  });

  // What the suite can't show without harm to a real server, or on a product set up like the one above.
  const alone = async (o: { site: boolean }, f: (t: { gtm: Gtm; say: (token: string, s: object) => Promise<Receipt>; look: (at: string) => Promise<Response>; token: string }) => Promise<void>) => {
    const { gtm, ask } = await openTract(o);
    try {
      const { token } = await gtm.statements.addKey({ name: "Mine", is: "agent" });
      const post = (verb: string, key: string, body: unknown) => ask(`${URL_}/${verb}`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
      await f({ gtm, token, look: (at) => post("look", token, { at }), say: async (key, s) => ((await (await post("say", key, { say: [{ id: randomUUID(), space: "kitshop", ...s }] })).json()) as { receipts: [Receipt] }).receipts[0] });
    } finally {
      await gtm.close();
    }
  };
  const person = async (gtm: Gtm) => {
    const k = await makeKey();
    return { key: k.key.privateKey, token: (await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token };
  };
  const yes = async (p: { key: CryptoKey }, to: string, digest: string) => ({ is: "answer", space: to.split("/")[0], to, yes: true, digest, signed: await signAnswer(p.key, { to, yes: true, digest }) });
  // Kept, then planOf throws on it in every look after.
  it.fails("can still be looked at after someone asks for the act “constructor”", () => alone({ site: true }, async (t) => {
    await t.say(t.token, { is: "want", act: "constructor" }).catch(() => undefined);
    expect((await t.look("kitshop")).status).toBe(200);
  }));
  // said.unsaid() is asked about the address as it was sent, not the thing it leads to.
  it.fails("can't be told yes to something taken back, by writing its address another way", () => alone({ site: true }, async (t) => {
    const p = await person(t.gtm);
    const w = await t.say(t.token, { is: "want", act: "work", input: { ask: "Look into it" } });
    if (w.was !== "waiting") return;
    await t.say(t.token, { is: "unsay", of: w.at });
    expect((await t.say(p.token, await yes(p, w.at.replace("/said/", "/said/0"), w.digest))).was).toBe("refused");
  }));
  // unjudged() leaves trusted numbers to the record, which has nowhere to put them without a site.
  it.fails("still shows a pack's numbers after a yes, on a product with no live page", () => alone({ site: false }, async (t) => {
    const p = await person(t.gtm);
    const metric = "conform.example/checks";
    const pack = { id: "conform.example", version: "1", name: "Conform", says: "Counts checks.", metrics: [{ id: metric, one: "check", many: "checks", good: "up", adds: "sum" }] };
    await t.say(t.token, { is: "saw", from: "a test", numbers: [{ metric, day: addDays(localDay(), -2), value: 41 }] });
    const shows = async () => JSON.stringify(((await (await t.look("kitshop")).json()) as Seen).thing?.series ?? []).includes(",41]");
    if (!(await shows())) return;
    const w = await t.say(t.token, { is: "want", space: "~", act: "pack", input: { judge: true, pack } });
    if (w.was === "waiting") await t.say(p.token, await yes(p, w.at, w.digest));
    expect(await shows()).toBe(true);
  }));
});

describe("a server that breaks one rule is caught", () => {
  const source = readFileSync(new URL("../examples/little-server/server.ts", import.meta.url), "utf8");
  const broken = async (swaps: [string, string][]): Promise<Little> => {
    let s = source;
    for (const [from, to] of swaps) {
      // A swap that no longer finds its line would pass a whole server off as a broken one.
      expect(s.split(from).length, `“${from}” should be in the little server once`).toBe(2);
      s = s.replace(from, () => to);
    }
    const m = (await import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(s)).toString("base64")}`)) as { createLittle: typeof createLittle };
    return m.createLittle();
  };
  it.concurrent.each<[string, string, [string, string][]]>([
    ["takes an agent's answer", "agent-answer", [[`if (key.who.is !== "person" || !key.publicKey)`, "if (false)"], ["if (!verify(", "if (key.publicKey && !verify("]]],
    ["takes any signature", "signature", [["if (!verify(", "if (false && !verify("]]],
    ["takes a signature again on another ask", "signature", [["if (!verify(", `const used = log.some((k) => k.s.is === "want" && verify("sha256", Buffer.from(["tract/0 answer", saidAt(k), s.yes ? "yes" : "no", digest(planOf(k))].join("\\n")), { key: Buffer.from(key.publicKey, "base64"), format: "der", type: "spki", dsaEncoding: "ieee-p1363" }, Buffer.from(s.signed, "base64"))); if (!used && !verify(`]]],
    ["takes a yes to a plan that changed", "stale-digest", [["if (digest(planOf(k)) !== s.digest)", "if (false)"]]],
    ["lets a second answer win", "first-answer", [["if (answers.has(k.seq)) throw", "if (false) throw"]]],
    ["sends 0 for a day nobody read", "unread", [["on.get(d) ?? null", "on.get(d) ?? 0"]]],
    ["judges by numbers nobody trusted", "not-judged", [["judged: g?.judge === true && g.key.id === k.key.id && m?.adds === \"sum\" && m.good === \"up\"", "judged: true"]]],
    ["judges by another key's numbers", "pack-judged", [["g.key.id === k.key.id && m?.adds", "m?.adds"]]],
    ["judges what was written down late", "late", [["> 3 * DAY)", "> 300 * DAY)"]]],
    ["skips one on every page", "paging", [["i < 0 ? Number(n) : i + 1", "i < 0 ? Number(n) : i + 2"]]],
    ["counts pages from the top", "paging", [["i < 0 ? Number(n) : i + 1", "Number(n) + 1"]]],
    ["keeps the same statement twice", "again", [["if (before) {", "if (false) {"]]],
    ["says `had` to other words", "same-id", [["if (canonical(before.s) !== canonical(s))", "if (false)"]]],
    ["trusts who a statement says it's from", "who", [["const s = read(raw);", "const s = read(raw); if (isBag(raw.by)) key = { ...key, who: raw.by };"]]],
    ["lets anyone take anything back", "unsay-others", [[`if (k.key.id !== key.id) throw new No("not_allowed", "Only whoever said it`, `if (false) throw new No("not_allowed", "Only whoever said it`]]],
    ["goes on counting what was taken back", "unsay", [[`k.s.is !== "unsay" && !taken.has(k.seq)`, `k.s.is !== "unsay"`]]],
    ["lets anyone say an act is done", "act-done", [["if (actOf(w.s.act)?.g.key.id !== key.id)", "if (false)"]]],
    ["never drops a pack", "pack-dropped", [[`by.delete(input.id ?? "")`, "void 0"]]],
    ["says a product is there but not yours", "not-yours", [["if (space !== \"~\" && !mine.includes(space)) throw nothing(space);", "if (space !== \"~\" && !mine.includes(space)) throw names.has(space) ? new Wrong(404, 'not_found', 'That one is not yours to see.') : nothing(space);"]]],
    ["doesn't notice a change while it's waited on", "wait-change", [["waiters.add(wake);", ""]]],
    ["answers a wait at once", "wait-nothing", [["if (left <= 0) return", "if (true) return"]]],
    ["gives a thing a new version each time", "versions", [["({ ...d, version: digest(d) })", "({ ...d, version: String(Math.random()) })"]]],
    ["keeps what it can't write back out", "long", [["need(shallow(raw),", "need(true,"]]],
  ])("%s", async (_, id, swaps) => {
    const caught = (await checkLittle(await broken(swaps))).find((r) => r.id === id);
    expect(caught?.ok, caught?.why).toBe(false);
  });
});
