// A copy of the strelva product as "shop", a person who can sign, two agents and Cofork's flows to drive by hand.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { setOff } from "../src/core/flow.ts";
import { TRACTS, type Item, type Wake } from "../src/env/flowstore.ts";
import { createEnv } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { readSignals } from "../src/env/signals.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Look, Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";

export const LATER = addDays(localDay(), 30);
export const agent = (name: string, people: string[] | null = null): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people });
// Cofork's own agent speaks of its wake under Cofork's name (mcp/two.ts).
export const tracts: Speaker = { ...agent("Claude Code"), key: TRACTS };

export const DRAWING = `flowchart LR
  s(["signal: Someone signs up / waitlist"])
  w[["agent: Welcomer / write a first hello / as they come / asks first"]]
  y{"if: What did they say?"}
  a["yes: Check it over"]
  n["note: Leave it"]
  s --> w
  w --> y
  y -->|"asks about price"| a
  y -->|"otherwise"| n`;

export const flowkit = async () => {
  const root = mkdtempSync(join(tmpdir(), "tract-flows-"));
  const gtm: Gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  cpSync(fileURLToPath(new URL("fixtures/strelva", import.meta.url)), join(root, "shop"), { recursive: true });
  const f = join(root, "shop", "strelva.tract");
  writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", "product: shop"));
  await gtm.truth.register(join(root, "shop"));
  const stopped: number[] = [];
  const runner = { name: "Claude", run: async () => undefined, stop: (id: number) => void stopped.push(id) } as unknown as AgentRunner;
  const env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  const person = (await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token)) as Speaker;
  const [claude, codex] = [agent("Claude Code"), agent("Codex")];

  const say = async (from: Speaker, s: Record<string, unknown>): Promise<Receipt> => {
    const [r] = await env.say([{ id: newId(), space: "shop", ...s }], from);
    if (!r) throw new Error("no receipt");
    return r;
  };
  const want = (from: Speaker, act: string, input: Record<string, unknown> = {}, on?: string) => say(from, { is: "want", act, input, ...(on ? { on } : {}) });
  const answer = async (to: { at: string; digest: string }, yes = true): Promise<Receipt> => {
    const a = { to: to.at, yes, digest: to.digest };
    return say(person, { is: "answer", ...a, signed: await signAnswer(k.key.privateKey, a) });
  };
  const yes = async (r: Receipt, y = true): Promise<Receipt> => {
    if (r.was !== "waiting") throw new Error(`not waiting: ${JSON.stringify(r)}`);
    return answer(r, y);
  };
  const look = (q: Look, from = person) => env.look(q, from);
  const thing = async (at: string, from = person): Promise<Thing> => {
    const t = (await look({ at }, from)).thing;
    if (!t) throw new Error(`nothing at ${at}`);
    return t;
  };
  const list = async (kind: string, from = person): Promise<Thing[]> => (await look({ at: "shop", kind }, from)).groups[0]?.things ?? [];
  const FLOW = "shop/flow/welcome";
  const draw = (text = DRAWING) => want(claude, "draw", { name: "Welcome", text });
  const limits = (text = DRAWING) => ({ text, a_day: 5, spend: 20, until: LATER });
  const turnOn = async (text = DRAWING) => yes(await want(claude, "turn-on", limits(text), FLOW));
  // Something happens to somebody, and the flow has it at the agent's box with a wake open: what the engine does.
  const arrive = async (who = "u-1"): Promise<{ item: Item; wake: Wake }> => {
    await say(claude, { is: "saw", from: "waitlist form", event: { sort: "waitlist", says: "Joined the list", who, key: newId(), url: "https://example.com/signup" } });
    const sig = (await readSignals(gtm, "shop")).find((s) => s.who === who);
    const turn = Number((await gtm.statements.list("shop", { is: ["want"] })).find((x) => x.s.is === "want" && x.s.act === "turn-on")?.seq);
    const started = await gtm.flows.start({ space: "shop", flow: "welcome", signal: sig?.id ?? `event-${newId()}`, sort: "waitlist", name: "Someone joined", turn, walker: setOff("s", { says: "Joined the list" }, Date.now(), 1) });
    const item = started && (await gtm.flows.save(started, { state: "agent", why: "It's an agent's turn.", walker: { ...started.walker, at: "w", visits: { s: 1, w: 1 } }, due: null }, { to: "w", why: "Next", by: "Cofork" }));
    const wake = item && (await gtm.flows.wake({ item: item.id, step: item.step, space: "shop", flow: "welcome", turn, box: "w", ask: { job: "write a first hello" } }));
    if (!item || !wake) throw new Error("didn't start");
    return { item, wake };
  };
  const close = async () => {
    await gtm.close();
    rmSync(root, { recursive: true, force: true });
  };
  return { gtm, env, runner, stopped, person, claude, codex, key: k.key.privateKey, say, want, answer, yes, look, thing, list, draw, limits, turnOn, arrive, close, FLOW };
};
export type Kit = Awaited<ReturnType<typeof flowkit>>;
