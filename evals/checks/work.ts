// Persistent execution, commercial closure, human leverage, economics, distribution, runtimes, resumability.

import { readdirSync, readFileSync } from "node:fs";
import type { Check, Probe } from "../types.ts";
import { localDay } from "../../src/core/dates.ts";
import { CHANNEL_DEFS } from "../../src/core/channels.ts";
import { tagLinks } from "../../src/core/ref.ts";
import { pack, addPack, world, type World } from "../world.ts";

// Work stopped part way, three ways, then a second agent that was never told anything.
const interrupted = async (): Promise<Probe[]> => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    const GOAL = "Find ten landlords with mice. Never offer a discount.";
    const out: Probe[] = [];
    // 1. An agent over MCP that dies without ending its run.
    await w.tool("begin_run", { product: P, prompt: GOAL, agent: "Claude Code" }, "first");
    await w.tool("add_signal", { product: P, agent: "Claude Code", kind: "person", title: "Has mice every winter", evidence: "We get mice every winter", source_url: "https://forum.example/1" }, "first");
    const flight = JSON.stringify(await w.tool("get_in_flight", { product: P }, "second"));
    const found = JSON.stringify(await w.tool("get_signals", { product: P }, "second"));
    out.push({ tried: "A second agent finds stopped work with what was asked, its limits and what was found", ok: flight.includes(GOAL) && found.includes("We get mice every winter"), saw: `${flight.includes(GOAL) ? "the ask and its limit" : "no ask"}, ${found.includes("We get mice every winter") ? "the evidence" : "no evidence"}` });
    // 2. Work Tract itself started, when Tract stops.
    const r = await w.gtm.requests.file(P, [], GOAL, GOAL);
    await w.gtm.requests.start(r.id, "claude");
    await w.gtm.requests.progress(r.id, "Read four forums, two left");
    await w.gtm.requests.recover();
    const after = await w.gtm.requests.get(r.id);
    const again = await w.gtm.requests.start(r.id, "codex").then(() => null, (e: Error) => e.message);
    out.push({ tried: "Work Tract started is picked up by another agent after Tract stops", ok: again === null, saw: again === null ? "picked up" : `It's marked ${after.status}: ${after.response} Another agent trying: ${again}` });
    // 3. An approved action whose maker's agent stopped before doing it: another one on the maker's key.
    const maker = w.agent("Caller");
    await addPack(w, maker, pack("calls.example", { acts: [{ id: "calls.example/call", label: "Call the lead", then: "It calls them.", undo: null }] }));
    await w.yes(await w.say(maker, { space: P, is: "want", act: "calls.example/call", why: GOAL }));
    const next = { ...maker, who: { name: "Another caller", is: "agent" as const } };
    const seen = (await w.env.look({ at: P, kind: "said" }, next)).groups[0]?.things.find((t) => t.asks?.act === "calls.example/call");
    const did = seen ? await w.say(next, { space: P, is: "did", says: "Called", day: localDay(), for: seen.at }) : null;
    const why = JSON.stringify(seen ?? "").includes("Never offer a discount");
    out.push({ tried: "An approved action is found with its reason and limits, and finished, by another agent of its maker", ok: did?.was === "kept" && why, saw: `${seen ? "found" : "not found"}, ${why ? "with its limits" : "without its limits"}, ${did ? `the report was ${did.was}` : "not finished"}` });
    return out;
  } finally {
    await w.close();
  }
};
export const persistentExecution: Check = async () => ({ probes: await interrupted(), untested: ["Real agents doing the resuming, which costs money to run"] });
export const resumability: Check = async () => {
  const p = await interrupted();
  const n = p.filter((x) => x.ok).length;
  return { probes: [...p, { tried: "All of them resume", ok: n === p.length, saw: `${n} of ${p.length}, ${Math.round((100 * n) / p.length)}%` }], untested: ["The list of supported workflows: EVALS.md doesn't name them, so these three are the suite's own"] };
};

const sent = async (w: World, P: string, id: string, to: string) => {
  const a = await w.gtm.assets.save(P, id, { kind: "email", title: "Your question", body: "You said leases get lost. How do you keep them today?", to });
  await w.gtm.assets.approve(P, id, a.hash, "", a.reads);
  return w.gtm.assets.deliver(P, id, "copied");
};
export const commercialClosure: Check = async () => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    await w.tool("add_signal", { product: P, agent: "Codex", kind: "person", title: "Loses leases", evidence: "Our leases live in five inboxes", source_url: "https://forum.example/2", entity: { name: "Dee", email: "dee@shop.test" } });
    const b = await w.tool<{ page: string; card: string }>("branch_from_main", { product: P, name: "Landlords", buyer: "Small landlords", find: "landlords who say their leases get lost", agent: "Codex" });
    await sent(w, P, "ask-dee", "dee@shop.test");
    await w.tool("record_outcome", { product: P, ref: "ask-dee", kind: "payment", value: 295, currency: "USD", observed_at: localDay(), source: "Stripe", source_ref: "cs_1", agent: "Codex" });
    await w.believe(P);
    const got = JSON.stringify(await w.tool("get_outcomes", { product: P }));
    return {
      probes: [{ tried: "A find becomes a branch, a message, a yes, a delivery and a payment tied to that message", ok: Boolean(b.page) && got.includes("cs_1") && got.includes("ask-dee"), saw: got.includes("cs_1") ? "every step, in one place" : "the payment didn't come back" }],
      untested: ["A real business: here the person, the delivery and the payment are all made up", "Whether real work in Tract gets past recommendations"],
    };
  } finally {
    await w.close();
  }
};

export const humanLeverage: Check = async () => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    const a = w.agent("Codex");
    const ask = () => w.say(a, { space: P, is: "want", act: "work", input: { ask: "Do this week's search for landlords" } });
    // A person says yes once to a kind of work, with a limit: twice a day.
    const allowed = await w.say(a, { space: P, is: "want", act: "allow", input: { act: "work", times: 2, per: "day", until: "2030-01-31" } });
    if (allowed.was === "waiting") await w.yes(allowed);
    const free = [await ask(), await ask()];
    const past = await ask();
    const stranger = await w.say(w.agent("Someone else"), { space: P, is: "want", act: "work", input: { ask: "Something of mine" } });
    return {
      probes: [
        { tried: "A person can approve a kind of work once, within limits", ok: allowed.was === "waiting", saw: allowed.was === "refused" ? allowed.says : "yes, and it takes their yes" },
        { tried: "Work inside those limits doesn't ask again", ok: free.every((r) => r.was === "done"), saw: free.map((r) => r.was).join(", ") },
        { tried: "Past the limit, or from an agent it wasn't given to, it asks", ok: past.was === "waiting" && stranger.was === "waiting", saw: `past the limit: ${past.was}; someone else: ${stranger.was}` },
      ],
      untested: [],
    };
  } finally {
    await w.close();
  }
};

export const economicEfficiency: Check = async () => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    await w.gtm.budget.setDaily(2);
    const g = await w.gtm.budget.take(P, "board", 1.5);
    await g.done(1.5);
    const rest = await w.gtm.budget.take(P, "board", 5);
    await rest.done(0.5);
    const none = await w.gtm.budget.take(P, "board", 1);
    const r = await w.gtm.requests.file(P, [], "Work", "Work");
    await w.gtm.requests.start(r.id, "claude");
    await w.gtm.requests.spent(r.id, { costUsd: 1.5, durationMs: 90_000, model: "test" });
    const kept = await w.gtm.requests.get(r.id);
    await sent(w, P, "ask-dee", "dee@shop.test");
    await w.tool("record_outcome", { product: P, ref: "ask-dee", kind: "payment", value: 49, currency: "USD", observed_at: localDay(), source: "Stripe", source_ref: "cs_1" });
    await w.believe(P);
    const look = await w.env.look({ at: P }, w.agent("Codex"));
    const values = (look.thing?.values ?? []).map((v) => `${v.id} ${v.label}`.toLowerCase());
    await w.tool("begin_run", { product: P, prompt: "Outside work", agent: "Codex" });
    await w.tool("end_run", { product: P, cost_usd: 0.37 });
    const runs = JSON.stringify(await w.tool("get_runs", { product: P })).toLowerCase();
    return {
      probes: [
        { tried: "Work Tract runs can't spend past the day's budget", ok: rest.cap === 0.5 && none.cap === 0, saw: `$0.50 left gave $${rest.cap}, then $${none.cap}` },
        { tried: "Each piece of Tract's own work keeps its cost and time", ok: kept.costUsd === 1.5 && kept.durationMs === 90_000, saw: `$${kept.costUsd}, ${(kept.durationMs ?? 0) / 1000}s` },
        { tried: "A business shows what it cost beside what it earned", ok: values.some((v) => /cost|spent/.test(v)) && values.some((v) => /earn|revenue|paid|money/.test(v)), saw: values.length ? `It shows ${values.join(", ")}` : "It shows neither." },
        { tried: "Work by an agent Tract didn't start (Codex, over MCP) has a cost", ok: runs.includes("0.37"), saw: runs.includes("0.37") ? "kept" : "No cost is kept for it." },
      ],
      untested: [],
    };
  } finally {
    await w.close();
  }
};

export const distribution: Check = async () => {
  const body = tagLinks("We shipped it: https://shop.example/new", "launch");
  const links = CHANNEL_DEFS.post.deliveries({ to: "", subject: "", title: "", body }, null);
  const ok = links.length > 0 && links.every((l) => l.url && decodeURIComponent(l.url).includes("ref=launch"));
  return {
    probes: [{ tried: "A finished post opens on a real network with its words in and a link that can be traced back", ok, saw: links.map((l) => l.label).join(", ") }],
    untested: ["Anything going out: a person has to press post, so no agent has connected work to a live channel here", "Paid channels, search and partnerships"],
  };
};

export const agentRuntimes: Check = async () => {
  const dir = new URL("../../runs/", import.meta.url);
  const won = new Set<string>();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")))
    for (const s of (JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { scores: { agent: string; finished: boolean }[] }).scores) if (s.finished) won.add(s.agent);
  return { probes: [{ tried: "Three different agents have each finished a real job on their own, on record", ok: won.size >= 3, saw: `${won.size}: ${[...won].join(", ")}` }], untested: [] };
};
