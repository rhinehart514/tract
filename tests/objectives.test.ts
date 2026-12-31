// Objectives and many at once (docs/adr/0054): anyone picks one up and nobody else does it twice, one
// ask changes hundreds with a result for every row, and money moved says what's given up.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { buildServer } from "../src/mcp/server.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Look, Receipt, Seen, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("fixtures/strelva", import.meta.url));
const agent = (name: string): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null });
const [claude, codex] = [agent("Claude Code"), agent("Codex")];

let root: string;
let gtm: Gtm;
let env: Env;
let person: Speaker;
let key: CryptoKey;

const business = async (id: string) => {
  cpSync(FIXTURE, join(root, id), { recursive: true });
  const f = join(root, id, "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${id}`));
  await gtm.truth.register(join(root, id));
};
const say = async (from: Speaker, s: Record<string, unknown>): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space: "shop", ...s }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const want = (from: Speaker, act: string, input: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => say(from, { is: "want", act, input, ...more });
const look = (q: Look, from: Speaker = person): Promise<Seen> => env.look(q, from);
const goals = async (at = "shop", q: Partial<Look> = {}): Promise<Thing[]> => (await look({ at, kind: "goal", limit: 200, ...q })).groups[0]?.things ?? [];
const goal = async (words: string, more: Record<string, unknown> = {}, from: Speaker = person) => {
  expect(await want(from, "goal", { goal: words, ...more })).toMatchObject({ was: "done" });
  return (await goals()).find((g) => g.name.includes(words))?.at ?? "";
};
const rows = (r: Receipt) => (r.was === "done" ? (r.rows ?? []) : []);
const says = (r: Receipt) => ("says" in r ? r.says : "");

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "tract-objectives-"));
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await business("shop");
  await business("cafe");
  env = createEnv(gtm);
  const k = await makeKey();
  key = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
});
afterEach(async () => {
  await gtm.close();
  rmSync(root, { recursive: true, force: true });
});

describe("picking up", () => {
  it("gives two agents two different objectives, and refuses the one somebody has", async () => {
    await goal("Ten paying shops", { measure: "paying shops", due: "2027-03-01" });
    await goal("A hundred visits", { measure: "visits" });
    const [a, b] = await Promise.all([want(claude, "pick-up", {}, { on: "shop" }), want(codex, "pick-up", {}, { on: "shop" })]);
    const at = (r: Receipt) => /shop\/goal\/[\w-]+/.exec(says(r) ?? "")?.[0] ?? "";
    expect(at(a)).toBeTruthy();
    expect(at(b)).toBeTruthy();
    expect(at(a)).not.toBe(at(b));
    expect(await want(codex, "pick-up", {}, { on: at(a) })).toMatchObject({ was: "refused" });
    // Both are held now, so there is nothing left to take.
    expect(await want(codex, "pick-up", {}, { on: "shop" })).toMatchObject({ was: "refused" });
  });

  it("hands off with a note that whoever takes it next reads", async () => {
    const at = await goal("Ten paying shops", { measure: "paying shops" });
    await want(claude, "pick-up", {}, { on: at });
    expect(await want(codex, "hand-off", {}, { on: at })).toMatchObject({ was: "refused" });
    expect(await want(claude, "hand-off", { note: "Three asked, two to go." }, { on: at })).toMatchObject({ was: "done" });
    const got = await want(codex, "pick-up", {}, { on: at });
    expect(says(got)).toContain("Three asked, two to go.");
  });

  it("skips what waits, is paused or is done", async () => {
    const first = await goal("Fix the checkout", { order: 1 });
    const second = await goal("Sell through it", { order: 2, waits: [first] });
    const third = await goal("Later", { order: 3 });
    await want(person, "set-goal", { state: "paused" }, { on: third });
    expect(says(await want(claude, "pick-up", {}, { on: "shop" }))).toContain(first);
    expect(await want(codex, "pick-up", {}, { on: "shop" })).toMatchObject({ was: "refused" });
    await want(person, "set-goal", { state: "done" }, { on: first });
    expect(says(await want(codex, "pick-up", {}, { on: "shop" }))).toContain(second);
  });
});

describe("many at once", () => {
  it("makes many across businesses in one ask, refuses only the bad rows, and takes it all back", async () => {
    const made = await want(claude, "each", { do: "goal", rows: [{ space: "shop", input: { goal: "A" } }, { space: "cafe", input: { goal: "B" } }, { space: "nowhere", input: { goal: "C" } }] }, { space: "~" });
    expect(rows(made).map((r) => r.was)).toEqual(["done", "done", "refused"]);
    expect((await goals("", {})).map((g) => g.name).sort()).toEqual(["A", "B"]);
    expect(await want(claude, "undo-each", { of: made.was === "done" ? made.at : "" }, { space: "~" })).toMatchObject({ was: "done" });
    expect(await goals("")).toEqual([]);
  });

  it("changes everything a query finds, and undo puts each back as it was", async () => {
    await goal("A", { money: 50 });
    await goal("B", { money: 500 });
    await goal("C", { money: 900 });
    const r = await want(claude, "each", { do: "set-goal", input: { state: "paused" }, find: { kind: "goal", where: [{ field: "money", over: 100 }] } });
    expect(rows(r)).toHaveLength(2);
    const paused = async () => (await goals("shop", { where: [{ field: "state", is: "paused" }] })).map((g) => g.name).sort();
    expect(await paused()).toEqual(["B", "C"]);
    await want(claude, "undo-each", { of: r.was === "done" ? r.at : "" });
    expect(await paused()).toEqual([]);
  });

  it("counts and groups without reading them all, across businesses", async () => {
    await want(claude, "each", { do: "goal", rows: [{ space: "shop", input: { goal: "A", money: 10 } }, { space: "shop", input: { goal: "B" } }, { space: "cafe", input: { goal: "C" } }] }, { space: "~" });
    const g = (await look({ kind: "goal", count: true, group: "business" })).groups[0];
    expect(g).toMatchObject({ total: 3, things: [] });
    expect(g?.by?.map((b) => b.total)).toEqual([2, 1]);
    const some = (await look({ kind: "goal", where: [{ field: "business", in: ["cafe"] }] })).groups[0];
    expect(some?.things.map((t) => t.name)).toEqual(["C"]);
  });
});

describe("money and attention", () => {
  it("says what each side gives up, moves only on the person's yes", async () => {
    const [a, b] = [await goal("A", { money: 300 }), await goal("B", { money: 100 })];
    const tried = await want(claude, "move", { from: a, to: b, money: 200, try: true });
    expect(tried).toMatchObject({ was: "done" });
    expect(says(tried)).toContain("$100");
    const asked = await want(claude, "move", { from: a, to: b, money: 200 });
    expect(asked.was).toBe("waiting");
    const money = async () => Object.fromEntries((await goals()).map((g) => [g.at, g.values?.find((v) => v.id === "money")?.value]));
    expect(await money()).toMatchObject({ [a]: 300, [b]: 100 });
    if (asked.was !== "waiting") throw new Error("not waiting");
    const yes = { to: asked.at, yes: true, digest: asked.digest };
    expect(await say(person, { is: "answer", ...yes, signed: await signAnswer(key, yes) })).toMatchObject({ was: "done" });
    expect(await money()).toMatchObject({ [a]: 100, [b]: 300 });
  });
});

describe("a workspace", () => {
  it("keeps what's selected and the query when the form changes, and leaves them behind in another business", async () => {
    const at = await goal("A", { money: 10 });
    expect(await want(claude, "workspace", { id: "board", name: "Board", surfaces: [{ id: "all", shows: "list", name: "All", look: { kind: "goal", group: "state" }, selected: [at], why: { [at]: "Closest" } }] })).toMatchObject({ was: "done" });
    for (const as of ["table", "steps", "timeline", "cards"]) expect(await want(claude, "arrange", { ops: [{ set: { id: "all", as } }] }, { on: "shop/workspace/board" })).toMatchObject({ was: "done" });
    const surface = async (s: string) => ((await look({ at: `${s}/workspace/board` })).thing?.data?.surfaces as { as?: string; selected?: string[]; why?: unknown; look?: unknown }[])[0];
    expect(await surface("shop")).toMatchObject({ as: "cards", selected: [at], look: { kind: "goal", group: "state" } });
    expect((await look({ at: "shop/workspace/board" })).groups[0]).toMatchObject({ total: 1, by: [expect.objectContaining({ total: 1 })] });
    expect(await want(claude, "reuse", { from: "shop/workspace/board" }, { space: "cafe" })).toMatchObject({ was: "done" });
    const there = await surface("cafe");
    expect(there?.look).toMatchObject({ kind: "goal" });
    expect(there?.selected).toBeUndefined();
    expect(there?.why).toBeUndefined();
  });
});

describe("what's read and kept", () => {
  it("keeps the good payments of a batch with a bad one", async () => {
    const pay = (id: string, amount: unknown) => ({ id, amount, currency: "USD", state: "paid" });
    const r = await say(claude, { is: "saw", from: "stripe", payments: [pay("ch_1", 20), pay("ch_2", "twenty"), pay("ch_3", 30)] });
    expect(r).toMatchObject({ was: "kept" });
    expect(says(r)).toContain("1 left out");
  });

  it("lists a harness few tools, and runs the rest through `more`", async () => {
    const server = buildServer(gtm, { product: "shop", lean: true });
    const [client, end] = InMemoryTransport.createLinkedPair();
    const waiting = new Map<number, (m: { result: unknown }) => void>();
    client.onmessage = (m) => waiting.get((m as { id: number }).id)?.(m as { result: unknown });
    await server.connect(end);
    await client.start();
    let n = 0;
    const rpc = <T>(method: string, params: Record<string, unknown>) =>
      new Promise<T>((done) => {
        const id = ++n;
        waiting.set(id, (m) => done(m.result as T));
        client.send({ jsonrpc: "2.0", id, method, params }).catch(() => done(undefined as T));
      });
    await rpc("initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "codex-cli", version: "0" } });
    await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    const listed = await rpc<{ tools: { name: string }[] }>("tools/list", {});
    expect(listed.tools.map((t) => t.name).sort()).toEqual(["get_checks", "look", "more", "say", "start_product"]);
    expect(JSON.stringify(listed.tools).length / 4).toBeLessThan(4000);
    const call = async (name: string, args: Record<string, unknown>) => (await rpc<{ content: { text: string }[]; isError?: boolean }>("tools/call", { name, arguments: args })).content[0]?.text ?? "";
    expect(await call("more", {})).toContain("get_offer:");
    expect(await call("more", { tool: "get_offer" })).toContain("properties");
    expect(await call("more", { tool: "get_checks", arguments: {} })).toContain("status");
    expect(await call("get_checks", {})).toContain("status");
  });
});
