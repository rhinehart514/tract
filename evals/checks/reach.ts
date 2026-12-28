// Agent equivalence and interface independence.

import { readFileSync } from "node:fs";
import type { Check, Probe } from "../types.ts";
import { ACTS } from "../../src/env/acts.ts";
import { createClient, newId } from "../../src/protocol/client.ts";
import { DOOR } from "../../src/env/door.ts";
import { terminal } from "../../src/env/terminal.ts";
import { localDay } from "../../src/core/dates.ts";
import { world } from "../world.ts";

// Everything the app can change, and how an agent does the same: a tool ("tool:"), something it can ask
// for ("ask:"), a command it can run ("cli:"), or none. An act that says it covers a
// route (ACTS[...].covers) counts for it. "yours" is a yes, a permission or a limit, which
// is a person's to give; it's counted and reported, not failed. "screen" changes only what the person's
// own screen shows. A route the app gains is an error here until someone says which it is.
const APP: Record<string, string> = {
  "post claims/:claim/confirm": "yours", "delete claims/:claim": "tool:propose_fact_change", "post rules": "tool:propose_rule", "post /api/proposals/:id": "yours",
  "post lists/:card/job": "none", "post lists/:card/fill": "none", "put things/layout": "tool:arrange_board", "post results/said": "tool:record_outcome",
  "put architecture": "tool:propose_architecture", "post restore": "tool:restore_checkpoint", "delete /api/products/:product": "yours", "post pages": "tool:fork_gtm", "post pages/:page/open": "screen",
  "patch pages/:page": "none", "put pages/:page/offer": "tool:propose_offer_change", "delete pages/:page": "none", "post commit-check": "none", "post history/undo": "tool:restore_checkpoint", "post history/keep": "yours",
  "post runs/:run/keep": "yours", "post runs/:run/undo": "tool:restore_checkpoint", "put trust": "yours", "post checkpoints": "tool:save_checkpoint", "post checkpoints/:id/restore": "tool:restore_checkpoint",
  "post /api/previews": "screen", "post requests": "ask:work", "post /api/requests/:id/run": "ask:work", "post connectors": "yours", "post /api/portfolio/commit-check": "none", "post /api/portfolio/connectors": "yours", "put /api/portfolio/budget": "yours",
  "put assets/:asset": "tool:suggest_asset", "delete assets/:asset": "none", "post assets/:asset/suggestion": "yours", "post assets/:asset/approve": "yours", "post assets/:asset/items/:item/approve": "yours", "post replies/approve": "yours",
  "post assets/:asset/pull-request": "none", "post assets/:asset/gmail": "none", "post assets/:asset/delivered": "none", "post communities/resume": "yours", "post assets/:asset/publish": "none",
  "post said": "tool:add_signal", "delete said/:id": "none", "delete advice": "screen", "post advice/adopt": "yours", "post branches": "tool:branch_from_main", "put scratch": "screen", "put /api/you": "screen", "post assets/:asset/approve-template": "yours", "put branches/:page/prediction": "none",
  "post branches/fill": "none", "post branches/:page/merge": "yours", "put bet": "none", "post results/pull": "cli:results", "post /api/start": "tool:start_product", "post /api/start/blank": "tool:start_product", "post /api/register": "tool:start_product",
  "post changes": "ask:code", "post asks/build": "ask:code", "post asks/shipped": "yours", "post /api/changes/:id/start": "yours", "delete /api/changes/:id": "none", "delete /api/requests/:id": "ask:stop", "post /api/key": "yours", "post /api/signals/dismiss": "none", "post /api/signals/:id/reopen": "none",
};
const routes = (): string[] => {
  const src = readFileSync(new URL("../../src/server/http.ts", import.meta.url), "utf8");
  return [...src.matchAll(/^ {4}\.(post|put|patch|delete)\(\s*"([^"]+)"/gm)].map((m) => `${m[1] ?? ""} ${(m[2] ?? "").replace(/^\/api\/products\/:product\/(?=.)/, "")}`);
};

export const agentEquivalence: Check = async () => {
  const w = await world();
  try {
    const all = routes();
    const cli = readFileSync(new URL("../../src/cli.ts", import.meta.url), "utf8");
    const tools = w.tools();
    const unknown = all.filter((r) => !(r in APP));
    const gone = Object.keys(APP).filter((r) => !all.includes(r));
    const false_ = Object.entries(APP).filter(([, h]) => (h.startsWith("tool:") && !tools.includes(h.slice(5))) || (h.startsWith("ask:") && !(h.slice(4) in ACTS)) || (h.startsWith("cli:") && !cli.includes(`case "${h.slice(4)}":`)));
    const covered = new Set(Object.values(ACTS as Record<string, { covers?: string[] }>).flatMap((a) => a.covers ?? []));
    const only = all.filter((r) => APP[r] === "none" && !covered.has(r));
    const yours = all.filter((r) => APP[r] === "yours");
    const real = all.filter((r) => APP[r] !== "screen" && APP[r] !== "yours").length;
    const [P = ""] = w.businesses;
    const branch = await w.tool<{ page: string }>("branch_from_main", { product: P, name: "Studios", buyer: "Small studios", find: "studios who say their site is out of date" });
    const asked = await w.say(w.agent("Codex"), { space: P, is: "want", act: "predict", on: `${P}/version/${branch.page}`, input: { says: "Studios will pay", pass: "3 pay", by: "2030-01-31" } });
    if (asked.was === "waiting") await w.yes(asked);
    const wrote = (await w.gtm.branches(P)).find((b) => b.id === branch.page)?.prediction?.pass === "3 pay";
    return {
      probes: [
        { tried: "Every change the app can make is accounted for", ok: !unknown.length && !gone.length && !false_.length, saw: unknown.length || gone.length || false_.length ? `Not accounted for: ${[...unknown, ...gone, ...false_.map(([r]) => r)].join(", ")}` : `${all.length} of them` },
        { tried: "Every one of them can be made, or asked for, by an agent", ok: !only.length, saw: only.length ? `${only.length} of ${real} only a person's screen can start: ${only.join(", ")}` : `all ${real}` },
        { tried: "An agent writes a branch's prediction", ok: wrote, saw: asked.was === "refused" ? asked.says : wrote ? "written" : asked.was },
      ],
      untested: [`Whether an agent someone authorized should be able to do the ${yours.length} that are a yes, a permission or a limit. None can today: ${yours.join(", ")}`, "Whether an agent can find everything a person can read on each screen"],
    };
  } finally {
    await w.close();
  }
};

export const interfaceIndependence: Check = async () => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    const probes: Probe[] = [];
    const day = localDay();
    const note = (via: string) => `Sold at the market, noted through ${via}`;
    const token = (await w.gtm.statements.addKey({ name: "Any program", is: "agent" })).token;
    const client = createClient({ url: `http://127.0.0.1${DOOR}`, token, fetch: ((u: string, i?: RequestInit) => w.app.request(u, i)) as typeof fetch });
    // One thing said through each way in, then all of it read back through each.
    await client.say({ id: newId(), space: P, is: "did", says: note("the API"), day });
    await w.tool("say", { say: [{ id: newId(), space: P, is: "did", says: note("MCP"), day }] });
    const lines: string[] = [];
    const io = { out: (s: string) => void lines.push(s), stdin: () => Promise.resolve(""), harness: "Codex", here: P } as unknown as Parameters<typeof terminal>[3];
    const code = await terminal(w.gtm, "say", ["did", note("the CLI")], io);
    const has = (text: string) => ["the API", "MCP", "the CLI"].filter((v) => !text.includes(note(v)));
    const viaApi = has(JSON.stringify(await client.look({ at: P, kind: "said" })));
    const viaMcp = has(JSON.stringify(await w.tool("look", { at: P, kind: "said" })));
    lines.length = 0;
    await terminal(w.gtm, "look", [P, "--kind", "said"], io);
    const viaCli = has(lines.join("\n"));
    probes.push({ tried: "Something noted through the API, MCP and the CLI reads the same through all three", ok: code === 0 && !viaApi.length && !viaMcp.length && !viaCli.length, saw: [viaApi, viaMcp, viaCli].some((x) => x.length) ? `Missing: API ${viaApi.join()}; MCP ${viaMcp.join()}; CLI ${viaCli.join()}` : "all three, everywhere" });
    // The commercial workflow, start to end, through the contract every client shares and nothing else.
    const refused: string[] = [];
    const step = async (says: string, s: { act: string; on?: string; input: Record<string, unknown> }) => {
      const [r] = await client.say({ id: newId(), space: P, is: "want", ...s });
      const end = r?.was === "waiting" ? await w.yes(r) : r;
      if (end?.was !== "done") refused.push(says);
    };
    await step("start a branch", { act: "branch", input: { name: "Studios", buyer: "Small studios", find: "studios who say their site is out of date" } });
    const made = (await client.look({ at: P, kind: "version" })).groups[0]?.things.find((t) => t.name === "Studios");
    const on = made ? { on: made.at } : {};
    await step("write its prediction", { act: "predict", ...on, input: { says: "Studios will pay", pass: "3 pay", by: "2030-01-31" } });
    await step("draft words that go out", { act: "draft", ...on, input: { id: "studio-post", kind: "post", body: "Is your site out of date?" } });
    await step("record a payment", { act: "result", input: { ref: "studio-post", kind: "payment", value: 49, currency: "USD", on: day, source: "Stripe", source_ref: "cs_1" } });
    const paid = (await w.gtm.branches(P)).find((b) => b.name === "Studios")?.results.payment ?? 0;
    probes.push({ tried: "The whole commercial workflow runs through the one contract every way in shares", ok: !refused.length && paid > 0, saw: refused.length ? `Can't be done there: ${refused.join(", ")}` : paid ? "every step, ending in a payment on the branch" : "The payment isn't on the branch." });
    return { probes, untested: ["The app itself, driven in a browser, in the same run"] };
  } finally {
    await w.close();
  }
};
