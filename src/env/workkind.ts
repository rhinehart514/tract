// A piece of work, as anyone reads it: in a list, only how it stands; on its own, everything that happened
// in it, so a person or another agent can look inside, and steer (./runs.ts). Whoever ran it, Tract's own
// agent or one that connected, it reads the same.

import { quiet } from "../canvas/requests.ts";
import type { AgentRequest, Step } from "../core/types.ts";
import { readWorkAsk } from "../core/workask.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Can, State } from "../protocol/types.ts";
import { canDo } from "./acts.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { fixed } from "./runs.ts";
import { allows } from "./said.ts";

const STATES = {
  open: { id: "open", label: "Waiting for an agent", tone: "wait" },
  queued: { id: "queued", label: "Waiting its turn", tone: "wait" },
  running: { id: "running", label: "Being worked on", tone: "wait" },
  paused: { id: "paused", label: "Paused", tone: "quiet" },
  done: { id: "done", label: "Done", tone: "good" },
  failed: { id: "failed", label: "Failed", tone: "bad" },
} satisfies Record<string, State>;
const stateOf = (r: AgentRequest): State => (quiet(r) ? STATES.open : r.status === "open" && r.queued ? STATES.queued : STATES[r.status]);

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const actsOn = (r: AgentRequest): Can[] => {
  const live = r.status === "open" || r.status === "running" || r.status === "paused";
  if (fixed(r)) return live ? [canDo("stop")] : [];
  const taken = r.status === "running" && r.holder && !quiet(r);
  const ids = {
    open: ["take-work", "pause", "redirect", "fork-run", "delegate", "stop"],
    running: [...(quiet(r) ? ["take-work"] : []), "pause", "redirect", "fork-run", "delegate", "stop", ...(taken ? ["step", "hand-in"] : [])],
    paused: ["resume-run", "redirect", "fork-run", "delegate", "stop"],
    done: ["redirect", "fork-run"],
    failed: ["redirect", "fork-run", "delegate"],
  }[r.status];
  return ids.map((id) => canDo(id));
};
// What a list carries: enough to place it, nothing that grows.
const brief = (space: string, r: AgentRequest) => {
  const asked = readWorkAsk(r.instruction);
  return { id: r.id, into: asked?.into ?? null, verb: asked?.verb ?? null, parent: r.parent ? addressOf(space, "work", String(r.parent)) : null, queued: r.status === "open" && Boolean(r.queued), started: r.createdAt, ms: r.durationMs };
};
const draft = (c: Ctx, r: AgentRequest): Draft => ({
  at: addressOf(c.product, "work", String(r.id)), kind: "work", name: clip(r.asked, 140), day: r.createdAt.slice(0, 10), state: stateOf(r),
  says: clip(r.status === "running" ? r.progress || "Started." : r.status === "paused" ? "Paused. It keeps its place." : r.response || (r.status === "open" ? (r.queued ? "It starts when another finishes." : "The next agent that connects picks it up.") : "It ended without saying anything."), 300),
  ...(r.response.length > 300 || r.steps.length ? { more: [...(r.response.length > 300 ? [r.response] : []), ...r.steps.slice(-20)] } : {}),
  ...(r.agent ? { by: { name: r.agent, is: "agent" as const } } : {}),
  ...(r.costUsd === null ? {} : { values: [{ id: "cost", label: "Cost", value: Math.round(r.costUsd * 100) / 100, unit: "$" }] }),
  data: brief(c.product, r),
  can: actsOn(r),
});
// Rows from before steps were kept have only their labels.
const stepsOf = (r: AgentRequest, rows: Step[]): Step[] => (rows.length ? rows : r.steps.map((says, i) => ({ n: i + 1, at: r.createdAt, kind: says === "Thinking" ? "thinking" : says.startsWith("Blocked") ? "blocked" : "tool", says, tool: "", input: "", output: "", ms: null, outside: false })));
// What it asked for that still waits on a person: where it stops.
const waiting = async (c: Ctx, r: AgentRequest): Promise<{ at: string; says: string }[]> => {
  const asks = (r.made ?? []).filter((m) => m.asks).map((m) => ({ ...m, seq: Number(partsOfAddress(m.at).id) })).filter((m) => m.seq > 0);
  const settled = await c.said.settledBy(asks.map((m) => m.seq));
  const open = await Promise.all(asks.map(async (m) => (settled.has(m.seq) || (await c.said.unsaid(m.at)) ? null : { at: m.at, says: m.says })));
  return open.flatMap((x) => x ?? []);
};
const whole = async (c: Ctx, r: AgentRequest): Promise<Draft> => {
  const asked = readWorkAsk(r.instruction);
  const [rows, waits, all] = await Promise.all([c.gtm.requests.steps(r.id), waiting(c, r), c.gtm.requests.list(c.product)]);
  const d = draft(c, r);
  return {
    ...d,
    links: [
      ...(asked ? [{ as: "in", to: asked.into, name: partsOfAddress(asked.into).id }] : []),
      ...(r.parent ? [{ as: "came from", to: addressOf(c.product, "work", String(r.parent)), name: `work ${r.parent}` }] : []),
      ...waits.map((w) => ({ as: "waits for your yes", to: w.at, name: clip(w.says, 120) })),
    ],
    data: {
      ...brief(c.product, r),
      words: asked ? asked.words : r.asked,
      said: r.words ? r.words.split("\n") : [],
      on: asked?.on ?? r.selection,
      forks: all.filter((x) => x.parent === r.id).map((x) => addressOf(c.product, "work", String(x.id))),
      agent: r.agent,
      assignee: r.assignee ?? "",
      connected: Boolean(r.holder),
      resumes: Boolean(r.session),
      cost: r.costUsd,
      tokens: r.tokens ?? null,
      response: r.response,
      // Only worth anything while it's being written: after that the flow itself is there.
      sketch: r.status === "running" ? (r.sketch ?? "") : "",
      made: (r.made ?? []).filter((m) => !m.asks).map((m) => ({ at: m.at, says: m.says })),
      waits,
      steps: stepsOf(r, rows),
    },
  };
};

export const WORK_KIND: Kind = {
  id: "work", one: "Piece of work", many: "Being worked on", says: "Something an agent was asked to do, and how it's going. Look at one for every step, and to steer it.",
  list: async (c) => (allows(c.from.people, c.product) ? (await c.gtm.requests.list(c.product)).map((r) => draft(c, r)) : []),
  async get(c, id) {
    if (!allows(c.from.people, c.product) || !/^[1-9]\d{0,14}$/.test(id)) return null;
    const r = await c.gtm.requests.get(Number(id)).catch(() => null);
    return r?.product === c.product ? whole(c, r) : null;
  },
};
