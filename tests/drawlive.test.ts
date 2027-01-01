// A drawing is written out where it can be watched, kept as if it had been said, and put right once when
// it can't be used. The run has no tools at all.

import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAgentRunner } from "../src/canvas/runner.ts";
import { typed, typedOut } from "../src/core/drawask.ts";
import { readFlow, soFar, type Flow } from "../src/core/flow.ts";
import { readFlows } from "../src/env/flows.ts";
import { landDrawing } from "../src/env/land.ts";
import { flowkit, type Kit } from "./flowkit.ts";

const GOOD = `Name: Hotel checks
\`\`\`
flowchart LR
  hotels(["signal: Hotels in Buffalo / row"])
  write[["agent: Writer / write two lines / as they come / asks first"]]
  price["price: A month, 49"]
  hotels --> write
  write --> price
  %% says write "Hi {name}, it's {price}."
\`\`\`
I drew it from your list to the money. You give it the list.`;
const BAD = GOOD.replace("  write --> price", '  pick["split: Two, 50"]\n  write --> pick\n  pick --> price');

let t: Kit;
let prompts: string[];
let options: Options[];
let sketches: string[];
beforeEach(async () => {
  t = await flowkit();
  [prompts, options, sketches] = [[], [], []];
});
afterEach(async () => t.close());

const base = { uuid: "0", session_id: "s", parent_tool_use_id: null };
// Writes each answer out a little at a time.
const draws = (...answers: string[]) => {
  const requests = { ...t.gtm.requests, sketch: async (id: number, text: string) => (sketches.push(text), t.gtm.requests.sketch(id, text)) };
  const query = ({ prompt, options: o = {} }: { prompt: unknown; options?: Options }) =>
    (async function* () {
      prompts.push(String(prompt));
      options.push(o);
      const text = answers[prompts.length - 1] ?? "";
      for (let i = 0; i < text.length; i += 40) {
        yield { ...base, type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: text.slice(i, i + 40) } } } as unknown as SDKMessage;
        await new Promise((r) => setTimeout(r, 35));
      }
      yield { ...base, type: "result", subtype: "success", is_error: false, duration_ms: 5, result: text, total_cost_usd: 0.01, usage: {}, modelUsage: {}, permission_denials: [] } as unknown as SDKMessage;
    })();
  return createAgentRunner(requests, t.gtm.connectors, { dir: ":memory:", sqlite: ":memory:" }, { query: query as never, land: (r, d) => landDrawing(t.gtm, r, d) });
};
const ask = async (words: string, runner: ReturnType<typeof draws>, on?: string) => {
  await t.yes(await t.want(t.claude, "describe", { words }, on));
  const [r] = await t.gtm.requests.list("shop");
  if (!r || !runner) throw new Error("nothing asked");
  await runner.run(r, "/tmp");
  await runner.halted?.(r.id);
  for (let i = 0; i < 400 && (await t.gtm.requests.get(r.id)).status === "running"; i++) await new Promise((x) => setTimeout(x, 10));
  return t.gtm.requests.get(r.id);
};

describe("a drawing written out", () => {
  it("is watched as it's written, then kept as a flow", async () => {
    const r = await ask("I want to sell rodent checks to hotels for $49 a month", draws(GOOD));
    expect(r).toMatchObject({ status: "done", response: "I drew it from your list to the money. You give it the list.", costUsd: 0.01 });
    const [f] = await readFlows(t.gtm, "shop");
    expect(f).toMatchObject({ name: "Hotel checks", at: "shop/flow/hotel-checks" });
    expect(r.made?.[0]?.at).toBe("shop/flow/hotel-checks");
    expect(sketches.length).toBeGreaterThan(1);
    const sizes = sketches.map((s) => soFar(typed(s).text).boxes.length);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sizes.at(-1)).toBe(3);
    expect(options[0]).toMatchObject({ tools: [], mcpServers: {}, strictMcpConfig: true, includePartialMessages: true });
    expect(options[0]?.outputFormat).toBeUndefined();
  });
  it("is put right once, and told what was wrong", async () => {
    const r = await ask("sell checks", draws(BAD, GOOD));
    expect(r.status).toBe("done");
    expect(prompts[1]).toContain("needs two links out");
    expect(r.costUsd).toBeCloseTo(0.02);
  });
  it("says so when there's no drawing in it", async () => {
    expect(await ask("sell checks", draws("Sure!", "I can't."))).toMatchObject({ status: "failed", response: expect.stringContaining("no drawing") });
    expect(await readFlows(t.gtm, "shop")).toHaveLength(0);
  });
  it("changes only the flow it was asked about, and keeps the list on it", async () => {
    await t.want(t.person, "import", { text: "Hotel\nThe Curtiss\nHotel Henry", name: "hotels.csv" });
    const list = (await t.gtm.brought.list("shop"))[0]?.id ?? "";
    const text = `flowchart LR\n  hotels(["signal: Hotels / row"])\n  n["note: N"]\n  hotels --> n\n  %% holds hotels ${list}`;
    await t.want(t.claude, "draw", { name: "Welcome", text });
    await ask("add a letter", draws(GOOD.replace("Name: Hotel checks", "Name: Something else") + "\n%% holds hotels made-up"), t.FLOW);
    const flows = await readFlows(t.gtm, "shop");
    expect(flows.map((f) => f.name)).toEqual(["Welcome"]);
    expect((readFlow(flows[0]?.text ?? "") satisfies Flow).boxes.find((b) => b.id === "hotels")?.holds).toBe(list);
  });
  it("is told the lists by their columns, never who is on them", async () => {
    await t.want(t.person, "import", { text: "Hotel,Rooms\nThe Curtiss,68\nHotel Henry,88", name: "hotels.csv" });
    await ask("sell checks", draws(GOOD));
    expect(prompts[0]).toContain("Rooms");
    expect(prompts[0]).not.toContain("Curtiss");
    expect(prompts[0]).not.toContain("How to hand it over");
  });
  it("reads what was written however it was dressed", () => {
    expect(typed("**Name:** Cafe club\n\n```mermaid\nflowchart TD\n  a[\"note: A\"]\n```\nDone.")).toEqual({ name: "Cafe club", text: 'flowchart TD\n  a["note: A"]', says: "Done." });
    expect(typed("Name: X\nflowchart LR\n  a[\"no")).toMatchObject({ name: "X", says: "" });
    expect(typedOut("x\nHow to hand it over:\ny", { text: "T", says: ["S"] })).toMatch(/^x\n[^]*T[^]*- S$/);
  });
});
