// Capability extension, composability, minimal primitives, modularity, and the target of no core changes.

import type { Check, Probe } from "../types.ts";
import { addDays, localDay } from "../../src/core/dates.ts";
import { DOOR } from "../../src/env/door.ts";
import { terminal } from "../../src/env/terminal.ts";
import type { Seen } from "../../src/protocol/types.ts";
import { TOOL_PRIMITIVES } from "../../src/mcp/primitives.ts";
import { addPack, pack, world, type World } from "../world.ts";

const COUNTS = pack("counts.example", { metrics: [{ id: "counts.example/bookings", one: "booking", many: "bookings", good: "up", adds: "sum" }] });
const CALLS = pack("calls.example", { acts: [{ id: "calls.example/call", label: "Call the lead", input: { type: "object", properties: { who: { type: "string" } }, required: ["who"], additionalProperties: false }, then: "It calls them.", undo: null }] });
const tables = async (w: World): Promise<number> => (await w.gtm.store.all("select table_name from information_schema.tables where table_schema = 'public'")).length;

const added = async (w: World): Promise<Probe[]> => {
  const [P = ""] = w.businesses;
  const maker = w.agent("Someone else's agent");
  const before = { tools: w.tools().length, tables: await tables(w) };
  await addPack(w, maker, COUNTS);
  await addPack(w, maker, CALLS);
  const r = await w.say(maker, { space: P, is: "saw", from: "Its own calendar", numbers: [1, 2, 3].map((n) => ({ metric: "counts.example/bookings", day: addDays(localDay(), -n), value: n })) });
  const want = await w.say(w.agent("Another agent"), { space: P, is: "want", act: "calls.example/call", input: { who: "The lead" } });
  const done = await w.yes(want);
  const key = (await w.gtm.statements.addKey({ name: "Any program", is: "agent" })).token;
  const api = await (await w.app.request(`${DOOR}/look`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ at: P }) })).text();
  const mcp = JSON.stringify(await w.tool("look", { at: P }));
  const lines: string[] = [];
  await terminal(w.gtm, "look", [P], { out: (s: string) => void lines.push(s), stdin: () => Promise.resolve(""), harness: "Codex", here: P } as unknown as Parameters<typeof terminal>[3]);
  const missing = Object.entries({ API: api, MCP: mcp, CLI: lines.join("\n") }).filter(([, t]) => !t.includes("bookings")).map(([n]) => n);
  return [
    { tried: "A new number and a new action, made by someone else, go in while Tract runs", ok: r.was === "kept" && done.was === "done", saw: `the number was ${r.was}, the action was ${done.was}` },
    { tried: "The new number shows through the API, MCP and the CLI with none of them changed", ok: !missing.length, saw: missing.length ? `Not shown through ${missing.join(", ")}` : "all three" },
    { tried: "Neither needed a new tool or a new table", ok: w.tools().length === before.tools && (await tables(w)) === before.tables, saw: `${w.tools().length - before.tools} tools, ${(await tables(w)) - before.tables} tables` },
  ];
};

const channel = async (w: World): Promise<Probe> => {
  const r = await w.say(w.agent("Someone else's agent"), { space: "~", is: "want", act: "pack", input: { pack: { ...pack("radio.example", {}), channels: [{ id: "radio.example/spot", label: "Local radio" }] } } });
  if (r.was === "waiting") await w.yes(r);
  const listed = JSON.stringify(await w.tool("get_channels", { query: "radio" })).includes("Local radio");
  return { tried: "A new place to reach customers (local radio) goes in without changing Tract", ok: listed, saw: r.was === "refused" ? `Refused: ${r.says}` : listed ? "It's listed with the rest." : "It went in, and agents aren't told of it." };
};

export const capabilityExtension: Check = async () => {
  const w = await world();
  try {
    return { probes: await added(w), untested: ["A new kind of thing with its own state, which can't be added from outside today"] };
  } finally {
    await w.close();
  }
};
export const noCoreChanges: Check = async () => {
  const w = await world();
  try {
    return { probes: [...(await added(w)), await channel(w)], untested: [] };
  } finally {
    await w.close();
  }
};

export const composability: Check = async () => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    const [a, b] = [w.agent("Maker one"), w.agent("Maker two")];
    await addPack(w, a, COUNTS, true);
    await addPack(w, b, CALLS);
    for (let n = 1; n < 15; n++) await w.say(a, { space: P, is: "saw", from: "Its own calendar", numbers: [{ metric: "counts.example/bookings", day: addDays(localDay(), -n), value: 4 }] });
    // Maker two knows nothing of maker one: it reads a number by its id and acts on it.
    const seen = await w.env.look({ at: P }, b);
    const series = (s: Seen) => s.thing?.series?.find((x) => x.metric === "counts.example/bookings");
    const n = series(seen)?.days.filter(([, v]) => v !== null).length ?? 0;
    const want = await w.say(b, { space: P, is: "want", act: "calls.example/call", input: { who: "The lead" }, why: `${n} days of bookings read` });
    const yes = await w.yes(want);
    const did = await w.say(b, { space: P, is: "did", says: "Called the lead", day: localDay(), ...(want.was === "waiting" ? { for: want.at } : {}) });
    return {
      probes: [
        { tried: "One maker's agent reads another maker's number through the shared contract", ok: n === 14, saw: `${n} of 14 days` },
        { tried: "It acts on it with its own action, and says it's done", ok: yes.was === "done" && did.was === "kept", saw: `the yes was ${yes.was}, the report was ${did.was}` },
      ],
      untested: ["Capabilities made by people outside this project: both here are the test's own", "More than two together"],
    };
  } finally {
    await w.close();
  }
};

export const minimalPrimitives: Check = async () => {
  const w = await world();
  try {
    const tools = w.tools();
    const loose = tools.filter((t) => !(t in TOOL_PRIMITIVES));
    return {
      probes: [{ tried: "Every agent tool sits on one of the four primitives", ok: !loose.length, saw: loose.length ? loose.join(", ") : `${tools.length} tools, ${new Set(Object.values(TOOL_PRIMITIVES).map((t) => t.primitive)).size} primitives` }, ...(await added(w)).slice(2)],
      untested: [`Whether ${tools.length} tools beside a two-verb contract is more than there should be: EVALS.md says "where appropriate", which is Jacob's to judge`],
    };
  } finally {
    await w.close();
  }
};

export const modularity: Check = async () => {
  const w = await world();
  try {
    const [P = ""] = w.businesses;
    await w.yes(await w.say(w.agent("Codex"), { space: P, is: "want", act: "work", input: { ask: "Find ten buyers" } }));
    // Every agent Tract can start on its own, each stood in for by a stub of its command.
    const { RUNNERS } = (await import("../../src/canvas/runners.ts" as string).catch(() => ({ RUNNERS: {} }))) as { RUNNERS: Record<string, unknown> };
    const vendors = Object.keys(RUNNERS);
    return {
      probes: [
        { tried: "Approved work runs on a stand-in agent with nothing else changed", ok: w.started.length === 1, saw: `${w.started.length} started` },
        { tried: "Tract's own work can run on more than one vendor's agent", ok: vendors.length > 1, saw: vendors.length > 1 ? vendors.join(", ") : "Only Claude's." },
      ],
      untested: ["Code changes, Gmail drafts and pulled results on another vendor's agent", "Swapping the database"],
    };
  } finally {
    await w.close();
  }
};
