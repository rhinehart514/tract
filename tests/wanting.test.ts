// Who may start what (docs/specs/one-loop.md): a person's own signed ask starts at once, anyone else's
// waits, and the day's budget still holds. Forks are stopped with why and forked again.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import type { WantRead } from "../src/core/forks.ts";
import type { Move } from "../src/core/moves.ts";
import type { AgentRequest } from "../src/core/types.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signWant } from "../src/protocol/sign.ts";
import type { Receipt, Thing, Want } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";

const root = mkdtempSync(join(tmpdir(), "tract-wanting-"));
let gtm: Gtm;
let env: Env;
let person: Speaker;
let key: CryptoKey;
let can = true;
const ran: AgentRequest[] = [];
const runner = { name: "Claude", run: async (r: AgentRequest) => void ran.push(r), stop: () => undefined } as unknown as AgentRunner;
const agent: Speaker = { key: "mcp:Codex", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
const B = "bread";

const want = (act: string, input: Record<string, unknown>, on?: string, space = B): Want => ({ id: newId(), space, is: "want", act, input, ...(on ? { on } : {}) });
const say = async (from: Speaker, w: Want): Promise<Receipt> => {
  const [r] = await env.say([w], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const signed = async (w: Want): Promise<Receipt> => say(person, { ...w, signed: await signWant(key, w) });
const look = async (at: string, kind: string): Promise<Thing[]> => (await env.look({ ...(at ? { at } : {}), kind }, person)).groups[0]?.things ?? [];
const wantRead = async (name: string): Promise<WantRead> => (await look(B, "forks")).find((t) => t.name.includes(name))?.data as unknown as WantRead;

beforeAll(async () => {
  process.env.TRACT_FOLDER = join(root, "businesses");
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  env = createEnv(gtm, { runner: () => (can ? runner : null) });
  const k = await makeKey();
  key = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
});
afterAll(async () => {
  delete process.env.TRACT_FOLDER;
  await gtm.close();
  rmSync(root, { recursive: true, force: true });
});

describe("wanting something", () => {
  it("waits when an agent asks, even one that sends a signature", async () => {
    const w = want("start", { name: "Bread", goal: "Sell bread to offices" }, undefined, "~");
    expect((await say(agent, w)).was).toBe("waiting");
    expect(await say(agent, { ...w, id: newId(), signed: await signWant(key, w) })).toMatchObject({ was: "refused", code: "not_allowed" });
    expect(ran).toEqual([]);
    expect(await gtm.truth.list()).toEqual([]);
  });
  it("refuses a signature that isn't over what was asked", async () => {
    const w = want("start", { name: "Bread" }, undefined, "~");
    const other = await signWant(key, { ...w, input: { name: "Cake" } });
    expect(await say(person, { ...w, signed: other })).toMatchObject({ was: "refused", code: "not_allowed" });
  });
  it("starts at once on the person's signature, straight to agents finding ways", async () => {
    const r = await signed(want("start", { name: "Bread", goal: "Sell bread to offices" }, undefined, "~"));
    expect(r.was).toBe("done");
    expect(ran).toHaveLength(1);
    expect(ran[0]?.instruction).toContain("Sell bread to offices");
    // The sentence is what it is, and no aim until one is said.
    expect((await gtm.truth.offer("bread")).offer).toBe("Sell bread to offices");
    expect((await look("bread", "system"))[0]?.data).toMatchObject({ model: { path: { aim: null, otherAim: null } } });
  });
  it("says what will pick it up when no agent is there, or the day's money is spent", async () => {
    can = false;
    expect(await signed(want("goal", { goal: "Sell rolls to cafes" }))).toMatchObject({ was: "done", says: expect.stringContaining("the next one that connects") });
    can = true;
    const daily = (await gtm.budget.today()).daily;
    await gtm.budget.setDaily(0);
    expect(await signed(want("goal", { goal: "Sell crusts to ducks" }))).toMatchObject({ was: "done", says: expect.stringContaining("is spent") });
    await gtm.budget.setDaily(daily);
    expect(ran).toHaveLength(1);
  });
  it("never lets a signature stand for what reaches people", async () => {
    const r = await signed(want("publish", {}, `${B}/copy/nothing`));
    expect(r.was).not.toBe("done");
  });
});

describe("forks", () => {
  let idea = "";
  it("is read as a want with its forks, and none has reached a step nobody took it to", async () => {
    const goal = (await look(B, "goal")).find((g) => g.name.includes("Sell bread"));
    await say(agent, want("idea", { name: "Desk loaf", says: "A loaf a week to each desk", who: "Small offices", pays: "They buy lunch out daily", price: "$30 a month", wrong_if: "Nobody orders twice" }, goal?.at));
    const read = await wantRead("Sell bread");
    expect(read.level).toBe("want");
    expect(read.nodes.map((n) => [n.kind, n.name])).toEqual([["want", "Sell bread to offices"], ["fork", "Desk loaf"]]);
    idea = read.nodes[1]?.at ?? "";
    expect(idea).toContain("/idea/");
    expect((await wantRead("Bread")).nodes.filter((n) => n.kind === "fork").flatMap((n) => n.steps).filter((s) => s.reached)).toEqual([]);
  });
  it("forks a fork only after the person's yes when an agent asks", async () => {
    const before = ran.length;
    expect((await say(agent, want("fork-idea", {}, idea))).was).toBe("waiting");
    expect(ran.length).toBe(before);
    expect((await signed(want("fork-idea", { how: "Charge per delivery", ways: 2 }, idea))).was).toBe("done");
    expect(ran.length).toBe(before + 1);
    expect(ran.at(-1)?.instruction).toContain("Charge per delivery");
  });
  it("stops one with why, which stays read, and brings it back", async () => {
    expect((await say(agent, want("stop-fork", { why: "Offices said no" }, idea))).was).toBe("waiting");
    expect((await signed(want("stop-fork", { why: "Offices said no" }, idea))).was).toBe("done");
    const node = async () => (await wantRead("Bread")).nodes.find((n) => n.at === idea);
    expect(await node()).toMatchObject({ ended: { how: "stopped", why: "Offices said no", by: "You" }, can: ["bring-back"] });
    expect((await signed(want("bring-back", {}, idea))).was).toBe("done");
    expect((await node())?.ended).toBeNull();
  });
  it("takes one in only on the person's yes, with no payment asked for", async () => {
    expect((await say(agent, want("take-in", {}, idea))).was).toBe("waiting");
    expect(await signed(want("take-in", {}, idea))).toMatchObject({ was: "done", says: expect.stringContaining("Nobody has paid") });
  });
});

describe("what to do next", () => {
  it("reads the same for a person and an agent, at once, and fresh after something is said", async () => {
    const quick = createEnv(gtm, { runner: () => runner, quick: true });
    const read = async (from: Speaker) => ((await quick.look({ kind: "next" }, from)).groups[0]?.things ?? []).map((t) => t.data as unknown as Move);
    const asked = async () => (await read(person)).find((m) => m.kind === "asked")?.items.length ?? 0;
    expect((await read(agent)).map((m) => m.id)).toEqual((await read(person)).map((m) => m.id));
    const before = await asked();
    await quick.say([want("work", { ask: "Price the loaves" })], agent);
    expect(await asked()).toBe(before + 1);
  });
});
