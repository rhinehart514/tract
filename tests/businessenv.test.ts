// A business as it works, through the protocol: what anyone can read of it, and what may be said about
// it, by whom (docs/adr/0060).

import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { must } from "../src/core/must.ts";
import type { Model } from "../src/core/operating.ts";
import type { Viewed } from "../src/core/view.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey } from "../src/protocol/sign.ts";
import type { Receipt, Statement } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

const P = "kitshop";
let gtm: Gtm;
let env: Env;
let dir: string;
let person: Speaker;
const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };

const shape = async (from: Speaker, ...say: Record<string, unknown>[]): Promise<Receipt> => must((await env.say([{ id: newId(), space: P, is: "want", act: "shape-business", input: { say } } as Statement], from))[0]);
const thing = async (at: string) => must((await env.look({ at: `${P}/${at}` }, agent)).thing);
const model = async (): Promise<Model> => ((await thing("business/now")).data as unknown as { model: Model }).model;
const make = async () => must((await model()).parts.find((p) => p.id === "make")).nums[0];

beforeAll(async () => {
  ({ dir } = kitshop());
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  env = createEnv(gtm, {});
  const k = await makeKey();
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
}, 240_000);
afterAll(async () => {
  await gtm.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("a business, read and shaped", () => {
  it("is there with nothing set up, in words an agent can work from", async () => {
    const t = await thing("business/now");
    expect(t.more?.join("\n")).toContain("Say what one costs you to make");
    expect((await model()).parts.map((p) => p.kind)).toEqual(expect.arrayContaining(["who", "offer", "price", "money", "make"]));
  });
  it("takes an agent's guess until a person says, and never after", async () => {
    await shape(agent, { is: "each", value: 9 });
    expect(await make()).toMatchObject({ v: 9, is: "assumed", from: "Codex's number" });
    await shape(person, { is: "each", value: 12 });
    await shape(agent, { is: "each", value: 2 });
    expect(await make()).toMatchObject({ v: 12, is: "assumed", from: "your number" });
  });
  it("has nowhere to put a number that's counted", async () => {
    for (const bad of [{ is: "sold", value: 400 }, { is: "in", value: 9000 }, { is: "each", value: -1 }, { is: "each", value: 5, counted: true }, { is: "limit", name: "Oven" }, { is: "month", value: 40 }]) expect([bad, (await shape(person, bad)).was]).toEqual([bad, "refused"]);
  });
  it("keeps a limit, and lets it go", async () => {
    await shape(person, { is: "limit", name: "Oven space", value: 12, per: "week" });
    expect((await model()).parts.find((p) => p.kind === "limit")?.name).toBe("Oven space");
    await shape(person, { is: "limit", name: "Oven space", drop: true });
    expect((await model()).parts.some((p) => p.kind === "limit")).toBe(false);
  });
  it("answers what somebody is after without changing anything", async () => {
    const before = JSON.stringify(await model());
    const v = (await thing(`view/${encodeURIComponent("raise the price to $98")}`).catch(() => thing("view/raise the price to $98"))).data as unknown as Viewed;
    expect(v.view.projected?.tweak.now).toBe(98);
    expect(JSON.stringify(await model())).toBe(before);
  });
  it("goes back to a day, where nothing can be done", async () => {
    const t = await thing("business/2020-01-01");
    expect(t.can ?? []).toEqual([]);
    expect(t.more?.[0]).toContain("As it stood that day");
  });
});
