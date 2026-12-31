// What somebody says they're trying to do, read and turned into its own environment
// (docs/specs/business-lab.md): the same aim however it's put, different aims differently, and the things
// in it the same to a person and an agent.

import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { readIntent } from "../src/core/intent.ts";
import type { Composed } from "../src/core/intentenv.ts";
import { must } from "../src/core/must.ts";
import type { Surface, Workspace } from "../src/core/workspace.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { checkSurface } from "../src/env/workspaces.ts";
import { newId } from "../src/protocol/client.ts";
import type { Receipt, Statement, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

const lead = (text: string) => readIntent(text, "2026-12-31").concerns[0]?.id;

describe("what somebody is after, read", () => {
  it.each([
    ["money", ["Find the fastest credible path to $5,000 MRR", "How do I get to $5k a month recurring", "I want 5000 dollars of monthly revenue", "what would it take to make $5,000/month", "get me to $5,000 MRR as fast as possible"]],
    ["market", ["Understand my market", "who is this actually for and what else do they use", "research the competition and demand", "is there a need for this", "help me figure out what my audience wants"]],
    ["buyers", ["Find 100 buyers", "get me 100 customers to talk to", "who would pay for this? I need 100", "prospect list of a hundred people with the problem", "find 100 people who'd buy"]],
    ["conversion", ["Improve conversion", "too many visitors leave without buying", "my funnel is leaking", "more of the people who click should sign up", "optimise the drop-off on the site"]],
    ["build", ["Build a new feature", "add a saved searches feature", "ship an export button", "implement a signup form on the site", "I want to redesign the estimator page"]],
    ["models", ["Compare business models", "should I charge monthly or once", "subscription vs one-off pricing", "what should I charge for this", "which way of monetizing gets me further"]],
    ["meeting", ["Prepare for a meeting", "I have a call with a customer tomorrow", "help me prep for coffee with a partner", "what should I ask when I talk to them", "follow up with the people waiting on me"]],
    ["experiments", ["Run five growth experiments", "give me 5 things to test this week", "set up some A/B tests", "I want to try a handful of bets on growth", "what experiments should I run"]],
    ["why", ["Why did revenue fall", "traffic dropped, what happened?", "why did we lose clicks on Dec 23", "investigate the decline in Google", "something broke last week, figure out what"]],
  ])("reads %s however it's put", (want, texts) => {
    expect(texts.map(lead)).toEqual(texts.map(() => want));
  });

  it("keeps the amount, the count and the day", () => {
    expect(readIntent("Find the fastest credible path to $5,000 MRR", "2026-12-31").aim).toMatchObject({ kind: "money", perMonth: 5000, says: "$5,000 a month" });
    expect(readIntent("who would pay for this? I need 100", "2026-12-31").aim).toMatchObject({ kind: "customers", amount: 100 });
    expect(readIntent("give me 5 things to test this week", "2026-12-31").count).toBe(5);
    expect(readIntent("why did we lose clicks on Dec 23", "2026-12-31").day).toBe("2026-12-23");
  });

  it("says what it didn't understand", () => {
    const read = readIntent("zorp the flimflam quixotically", "2026-12-31");
    expect(read.unread).toBe(true);
    expect(read.rest).toEqual(expect.arrayContaining(["zorp", "flimflam"]));
  });
});

const P = "kitshop";
let gtm: Gtm;
let env: Env;
let dir: string;
let person: Speaker;
const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };

const want = async (from: Speaker, act: string, input: Record<string, unknown>, about?: string): Promise<Receipt> => must((await env.say([{ id: newId(), space: P, is: "want", act, input, ...(about ? { on: about } : {}) } as Statement], from))[0]);
const see = async (at: string, where?: { field: string; is: string }[]): Promise<Thing> => must((await env.look({ at, ...(where ? { where } : {}) }, agent)).thing);
const intent = async (text: string): Promise<Composed> => (await see(`${P}/intent/${encodeURIComponent(text)}`)).data as unknown as Composed;
const kept = async (id: string): Promise<Workspace> => must(await gtm.workspaces.read(P, id));

beforeAll(async () => {
  ({ dir } = kitshop());
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  env = createEnv(gtm, {});
  person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: "x" })).token)) as Speaker;
}, 240_000);
afterAll(async () => {
  await gtm.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("an intent's environment", () => {
  const asked = ["Find the fastest credible path to $5,000 MRR", "Find 100 buyers", "Improve conversion", "Compare business models", "Run five growth experiments", "Why did revenue fall", "Build a new feature", "Prepare for a meeting", "Understand my market", "zorp the flimflam quixotically"];

  it("is composed with nothing set up and no agent, and differs by what was asked", async () => {
    const shapes = new Set<string>();
    for (const text of asked) {
      const c = await intent(text);
      expect(c.surfaces.length, text).toBeGreaterThan(0);
      for (const s of c.surfaces) expect(() => { checkSurface(s); }, `${text}: ${s.id}`).not.toThrow();
      shapes.add(c.surfaces.map((s) => `${s.shows}:${s.id}`).join());
    }
    expect(shapes.size).toBeGreaterThanOrEqual(8);
  });

  it("says what each open question would take, as things", async () => {
    const seen = await env.look({ kind: "question", where: [{ field: "intent", is: "Find 100 buyers" }] }, agent);
    const things = seen.groups.flatMap((g) => g.things);
    expect(things.length).toBeGreaterThan(0);
    for (const t of things) expect(t.says.length).toBeGreaterThan(0);
  });

  it("is told to an agent in one short look", async () => {
    const t = await see(`${P}/intent/${encodeURIComponent("Improve conversion")}`);
    const words = [t.says, ...(t.more ?? [])].join("\n");
    expect(words).toContain("Never:");
    expect(words.length).toBeLessThan(6000);
  });

  it("is kept as a workspace once, by an agent as by a person, and every surface reads", async () => {
    const said = await want(agent, "intend", { text: "Improve conversion" });
    expect(said.was, JSON.stringify(said)).toBe("done");
    const again = await want(person, "intend", { text: "Improve conversion" });
    expect(JSON.stringify(again)).toContain("Already here");
    const at = must(/workspace\/([\w-]+)/.exec(JSON.stringify(said)))[1] as string;
    const w = await kept(at);
    expect(w.goal).toBe("Improve conversion");
    const t = await see(`${P}/workspace/${at}`);
    expect(t.data).toBeTruthy();
  });

  it("turns anything in it into another form, and lays out ways at a step", async () => {
    await want(agent, "intend", { text: "Run five growth experiments" });
    const w = await kept("run-five-growth-experiments");
    const system = must(w.surfaces.find((s) => s.shows === "system"));
    for (const as of ["list", "canvas", "model", "compare", "document", "proof"] as Surface["shows"][]) {
      const receipt = await want(agent, "transform", { to: as }, `${P}/surface/${w.id}.${system.id}`);
      expect(receipt.was, `${as}: ${JSON.stringify(receipt)}`).toBe("done");
    }
    const forked = await want(agent, "fork", {}, `${P}/system-step/visit`);
    expect(forked.was, JSON.stringify(forked)).toBe("done");
  });

  it("says what can be done now, what needs a yes and what isn't connected", async () => {
    const t = await see(`${P}/possible/now`);
    const p = t.data as { now: unknown[]; yes: unknown[]; never: string[]; missing: unknown[] };
    expect(p.now.length).toBeGreaterThan(0);
    expect(p.never[0]).toContain("Send");
    expect(p.missing.length).toBeGreaterThan(0);
  });

  it("never lets an agent through what needs a yes", async () => {
    const receipt = await want(agent, "give-budget", { amount: 1 });
    expect(receipt.was).not.toBe("done");
  });
});
