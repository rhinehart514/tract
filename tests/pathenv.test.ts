// The measured way through a business, over the protocol: what may be said about it, by whom, and that the day's agent money
// is only a person's to split.

import { must } from "../src/core/must.ts";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import type { Path } from "../src/core/path.ts";
import type { Model } from "../src/core/operating.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer, signWant } from "../src/protocol/sign.ts";
import type { Receipt, Statement } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

const P = "kitshop";
let gtm: Gtm;
let env: Env;
let dir: string;
let person: Speaker;
let sign: CryptoKey;
const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };

const want = async (from: Speaker, act: string, input: Record<string, unknown>): Promise<Receipt> => must((await env.say([{ id: newId(), space: P, is: "want", act, input } as Statement], from))[0]);
const model = async (): Promise<Model> => (must((await env.look({ at: `${P}/business/now` }, agent)).thing).data as unknown as { model: Model }).model;
const path = async (): Promise<Path> => (await model()).path;

beforeAll(async () => {
  ({ dir } = kitshop());
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  env = createEnv(gtm, {});
  const k = await makeKey();
  sign = k.key.privateKey;
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
}, 240_000);
afterAll(async () => {
  await gtm.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("the way through a business, said and read", () => {
  it("is there with nothing set up", async () => {
    const s = await path();
    expect(s.steps.length).toBeGreaterThan(2);
    expect((await model()).holds.says).toBeTruthy();
  });
  it("opens from an address kept before there was one model", async () => {
    for (const at of [`${P}/system/main`, `${P}/business/main`]) expect((await env.look({ at }, agent)).thing?.data, at).toMatchObject({ model: { space: P, holds: expect.anything() } });
    const step = must((await path()).steps[1]).id;
    for (const at of [`${P}/system-step/${step}`, `${P}/part/${step}`]) expect((await env.look({ at }, agent)).thing?.data, at).toMatchObject({ step: { id: step } });
  });
  it("is corrected by saying so, and a person's word isn't overwritten by an agent's", async () => {
    const first = must((await path()).steps[1]).id;
    expect((await want(person, "set-system", { steps: [{ id: first, label: "Opened the page" }] })).was).toBe("done");
    expect((await want(agent, "set-system", { steps: [{ id: first, label: "Landed" }] })).was).toBe("done");
    expect(must((await path()).steps[1]).label).toBe("Opened the page");
    expect((await want(agent, "set-system", { steps: [{ id: "nope", label: "x" }] })).was).toBe("refused");
  });
  it("keeps an aim and a guess, shown as a guess", async () => {
    await want(person, "aim", { says: "$1,000 a month" });
    await want(agent, "set-system", { price: 50 });
    await want(agent, "assume-step", { what: "visit", value: 5, why: "a guess" });
    const s = await path();
    expect(s.aim).toMatchObject({ kind: "money", perMonth: 1000 });
    expect(s.assumptions[0]).toMatchObject({ what: "visit", value: 0.05, person: false });
  });
  it("keeps what's tried on a step, and leaves whether to go on to the person", async () => {
    const step = must((await path()).steps[1]).id;
    expect((await want(agent, "expect", { step, what: "A shorter form", low: 5, high: 10, work: `${P}/work/1` })).was).toBe("done");
    const bet = must((await path()).tests[0]);
    expect(bet).toMatchObject({ work: `${P}/work/1`, ended: null, low: 0.05, high: 0.1 });
    expect((await want(agent, "end-bet", { bet: bet.at, keep: false })).was).toBe("waiting");
    expect(must((await path()).tests[0]).ended).toBeNull();
    expect((await want(person, "end-bet", { bet: `${P}/said/999`, keep: false })).was).toBe("refused");
    const w = { id: newId(), space: P, is: "want" as const, act: "end-bet", input: { bet: bet.at, keep: false, why: "No time" } };
    expect(must((await env.say([{ ...w, signed: await signWant(sign, w) }], person))[0]).was).toBe("done");
    expect(must((await path()).tests[0]).ended).toMatchObject({ keep: false, why: "No time" });
    expect((await path()).steps.flatMap((x) => x.acting).some((a) => a.at === bet.at)).toBe(false);
  });
  it("leaves agent money to the person: an agent's ask waits, and more than the day is refused", async () => {
    const asked = await want(agent, "give-budget", { usd: 2 });
    expect(asked.was).toBe("waiting");
    expect(await gtm.budget.shares()).toEqual({});
    if (asked.was !== "waiting") return;
    const a = { to: asked.at, yes: true, digest: asked.digest };
    await env.say([{ id: newId(), space: P, is: "answer", ...a, signed: await signAnswer(sign, a) } as Statement], person);
    expect(await gtm.budget.shares()).toEqual({ [P]: 2 });
    expect((await want(agent, "give-budget", { usd: 50 })).was).toBe("refused");
  });
  it("holds each business to its share, and keeps others out of it", async () => {
    const g = await gtm.budget.take(P, "board", 10);
    expect(g.cap).toBe(2);
    expect((await gtm.budget.take("other", "board", 10)).cap).toBe(3);
    await g.done(0);
  });
  it("is one of the things every business can be set side by side in", async () => {
    const l = await env.look({ kind: "lineup" }, agent);
    expect(l.groups[0]?.things[0]?.more?.join(" ")).toContain("No dollar can be judged");
  });
});
