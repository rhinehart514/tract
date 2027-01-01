// Picking up somebody else's work: one look tells all of it, and a mistake in saying something back
// comes with what to say instead.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { createGtm, type Gtm } from "../src/app.ts";
import { localDay } from "../src/core/dates.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import { numberIn } from "../src/env/peoplekinds.ts";
import type { Speaker } from "../src/env/said.ts";
import { buildTwo } from "../src/mcp/two.ts";
import { newId } from "../src/protocol/client.ts";
import { memoryStore } from "../src/shared/store.ts";
import { kitshop } from "./kitshop.ts";

const P = "kitshop";
const TODAY = localDay();
const LONG = `${"Dana runs three stores and asked twice whether a second manager can approve swaps. ".repeat(3)}Nobody has answered Dana.`;
const agent: Speaker = { key: "1", who: { name: "Codex", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
type Out = { content: { text: string }[]; isError?: boolean };
let gtm: Gtm;
let env: Env;
let dir: string;
const over = (o: { cwd?: string } = { cwd: dir }) => {
  const tools = (buildTwo(gtm, o) as unknown as { _registeredTools: Record<string, { handler: (a: unknown, extra: unknown) => Promise<Out>; inputSchema: { parse(v: unknown): unknown } }> })._registeredTools;
  const call = (name: string) => async (a: unknown): Promise<string> => { const t = tools[name]; return (await t?.handler(t.inputSchema.parse(a), {}))?.content[0]?.text ?? ""; };
  return { look: call("look"), say: (...say: object[]) => call("say")({ say: say.map((s) => ({ id: newId(), ...s })) }) };
};

beforeAll(async () => {
  ({ dir } = kitshop());
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  await gtm.truth.register(dir);
  env = createEnv(gtm);
});
afterAll(async () => {
  await gtm.store.close?.();
  rmSync(dir, { recursive: true, force: true });
});

describe("where things stand", () => {
  it("tells it all in one look, uncut", async () => {
    const t = over();
    await t.say({ is: "think", says: LONG, about: P }, { is: "did", says: "Ran an ad to dental offices. Spent $40.", day: TODAY }, { is: "want", act: "rule", input: { value: "Never post in r/smallbusiness", kind: "note", scope: "global" } });
    await gtm.recordOutcome({ product: P, ref: "dana-1", kind: "payment", value: 24, currency: "USD", observedAt: TODAY, source: "Stripe", sourceRef: "cs_1", createdBy: "you" } as never);
    const all = await t.look({ at: P, kind: "stands" });
    for (const part of [LONG.trim(), "Spent $40", "Waiting for the person (", "Never post in r/smallbusiness", "$24 payment", "cs_1", "What it sells", "hasn't happened yet"]) expect(all).toContain(part);
    // The product's own list of what can be asked for isn't sent again with it.
    expect(all).not.toContain("Can be asked for: Ask an agent");
    // What waits is told once, as waiting.
    expect(all.split("Never post in r/smallbusiness").length).toBe(2);
  });

  it("tells one thing whole when its kind is given too", async () => {
    const t = over();
    const at = /\[(.*)\]/.exec(await t.say({ is: "think", says: `Second. ${LONG}`, about: P }))?.[1];
    expect(await t.look({ at, kind: "said" })).toContain("Nobody has answered Dana.");
  });

  it("says the site's own number for each person beside their words, not only inside the link", async () => {
    const t = over();
    await t.say({ is: "saw", from: "HN", words: { text: "Our backups failed for a month", who: "marcoz", url: "https://news.ycombinator.com/item?id=46850024" } });
    expect(await t.look({ at: P, kind: "stands" })).toContain("(HN, id 46850024, https://news.ycombinator.com/item?id=46850024)");
  });

  it("reads that number on any site, and never makes one up", () => {
    for (const [url, id] of [
      ["https://news.ycombinator.com/item?id=46850024", "46850024"],
      ["https://x.com/dana/status/1871234567890", "1871234567890"],
      ["https://github.com/o/r/issues/12#issuecomment-2345678", "2345678"],
      ["https://stackoverflow.com/questions/11227809/why-is-it-slow", "11227809"],
      ["https://community.test/t/late-rent/48213", "48213"],
      ["https://blog.test/2026/late-rent", ""],
      ["https://blog.test/late-rent", ""],
      ["not a link", ""],
      [null, ""],
    ] as const) expect(numberIn(url), String(url)).toBe(id);
  });

  it("says how much it left out, and where that is", async () => {
    const t = over();
    await t.say(...Array.from({ length: 40 }, (_, i) => ({ is: "think", says: `Note ${i}. ${"word ".repeat(120)}`, about: P })));
    const all = await t.look({ at: P, kind: "stands" });
    expect(all).toMatch(/And \d+ more: look at kind "said"/);
    expect(all.length).toBeLessThan(26_000);
  });

  it("keeps a person from whoever may not see people", async () => {
    await env.say([{ id: newId(), space: P, is: "saw", from: "texts", event: { sort: "asked", says: "Zelda wants a refund", who: "Zelda" } }], agent);
    const told = async (from: Speaker) => JSON.stringify(await env.look({ at: P, kind: "stands" }, from));
    expect(await told(agent)).toContain("Zelda");
    expect(await told({ ...agent, people: [] })).not.toContain("Zelda");
  });
});

describe("what one business learned", () => {
  it("reaches another without the customer's address", async () => {
    await env.say([{ id: newId(), space: P, is: "think", says: "Ask for the order twice: dee.o@shop.test paid the second time.", about: P }], agent);
    const { lessonsFor } = await import("../src/env/lessons.ts");
    const [l] = (await lessonsFor(gtm, "another")).filter((x) => x.says.startsWith("Ask for the order twice"));
    expect(l?.says).toBe("Ask for the order twice: (an email address) paid the second time.");
    const at = l?.at ?? "";
    expect(JSON.stringify(await env.look({ at }, { ...agent, people: [] }))).not.toContain("shop.test");
    expect(JSON.stringify(await env.look({ at }, agent))).toContain("dee.o@shop.test");
  });
});

describe("saying something back", () => {
  it("needs no product named: it's this one's", async () => {
    expect(await over().say({ is: "did", says: "Put up a sign", day: TODAY })).toMatch(/^Kept \[kitshop\/said\//);
  });
  it("says a made-up product isn't one, and which is yours", async () => {
    const said = await over().say({ is: "did", space: "stripe", says: "Put up a sign", day: TODAY });
    expect(said).toMatch(/There's no product called stripe here.*yours is kitshop/);
  });
  it("tells nobody that a product they can't read is there", async () => {
    const says = async (space: string) => { const [r] = await env.say([{ id: newId(), space, is: "did", says: "x", day: TODAY }], { ...agent, reads: ["mine"], speaks: ["mine"] }); return r?.was === "refused" ? r.says.replace(space, "?") : ""; };
    expect(await says(P)).toBe(await says("nowhere"));
  });
  it("shows how to file money, in words that work when sent", async () => {
    const t = over();
    const no = await t.say({ is: "saw", from: "Stripe", event: { sort: "payment", says: "Dana paid" } });
    const shown = /(\{"is": "want".*\})\}?, with/.exec(no)?.[1] ?? "";
    const s = JSON.parse(shown.replace("<the copy or person it came from>", "dana-2").replace("<the amount or how many>", "24").replace("<the day>", TODAY).replace("<the tool that shows it>", "Stripe")) as { input: object };
    expect(await t.say({ ...s, input: { ...s.input, currency: "USD" } })).toMatch(/^Waiting for the person's yes/);
  });
  it("says where an amount goes when nothing was asked for", async () => {
    expect(await over().say({ is: "did", says: "Ran an ad", day: TODAY, spent: 40 })).toContain("put it in `says`");
  });
});
