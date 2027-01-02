// A goal, a business or every business as a want and its forks (src/core/forks.ts), read live from
// what was said, what was tried, what agents did and what came back. Nothing here writes or keeps.

import { namedBranches } from "./named.ts";
import type { Branch } from "../core/branches.ts";
import { localDay } from "../core/dates.ts";
import { inTree, lifeOf, proofOf, refused, stepsOf, together, verdictOf, type Change, type Life, type Node, type Seen, type Standing, type StepId, type Turned, type Use, type WantRead } from "../core/forks.ts";
import { fillPrefix } from "../core/lists.ts";
import { countOf, moneyWords, MONEY_KINDS, type Outcome, type OutcomeKind } from "../core/outcomes.ts";
import type { AgentRequest, Asset } from "../core/types.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Address } from "../protocol/types.ts";
import { backing, made, readThinking, type IdeaRead, type Thinking } from "./ideas.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows, names } from "./said.ts";

// What counts as somebody answering: a visit only says a page was opened.
const HEARD: OutcomeKind[] = ["reply", "signup", "booking", "call", "subscriber", "listing", "install"];
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const cents = (n: number) => Math.round(n * 100) / 100;

// ---- what was said about each approach's life

const TURNS = ["pause-fork", "resume-fork", "stop-fork", "bring-back", "keep-running", "take-in"] as const;
type Kept1 = Turned & { order: number };
export type Turns = Map<Address, Kept1[]>;
// Read from the yeses that were carried out, in the order they were.
export const turnsIn = async (c: Pick<Ctx, "said" | "product">): Promise<Turns> => {
  const wants = await c.said.wants(c.product, [...TURNS]);
  const settled = await c.said.settledBy(wants.map((k) => k.seq));
  const out: Turns = new Map();
  for (const k of wants) {
    const s = settled.get(k.seq);
    if (!s?.yes || s.state !== "done" || k.s.is !== "want" || !k.s.on) continue;
    const i = (k.s.input ?? {}) as { why?: string; for?: string; parts?: string[] };
    out.set(k.s.on, [...(out.get(k.s.on) ?? []), { act: k.s.act as Turned["act"], by: k.by.name, order: s.order, ...(i.why ? { why: i.why } : {}), ...(i.for ? { for: i.for } : {}), ...(i.parts?.length ? { part: true } : {}) }]);
  }
  return out;
};
// An approach being tried has two addresses, the idea's and the version's: what was said on either holds.
export const lifeAt = (turns: Turns, ats: (Address | null)[]): Life => lifeOf(ats.flatMap((a) => (a ? (turns.get(a) ?? []) : [])).sort((a, b) => a.order - b.order));
// Every address that isn't simply going, and where it is instead.
export const setAside = async (c: Pick<Ctx, "said" | "product">): Promise<Map<Address, Standing>> => {
  const turns = await turnsIn(c);
  return new Map([...turns.keys()].flatMap((at) => ((is) => (is === "going" ? [] : [[at, is] as const]))(lifeAt(turns, [at]).is)));
};

// ---- where one was used again

// The furthest step a node has got to, in words.
const furthest = (n: Node): string => [...n.steps].reverse().find((s) => s.reached)?.label ?? "";
// Every place an approach (or a play of it) was brought to, among those the reader may read.
export const usesOf = async (c: Ctx, from: Address[]): Promise<Use[]> => {
  const known = (await c.gtm.truth.list()).filter((p) => allows(c.from.reads, p.id));
  const found = await Promise.all(
    known.map(async (p) => {
      const wants = (await c.said.wants(p.id, ["reuse"])).filter((k) => k.s.is === "want" && from.includes(String(k.s.input?.from)));
      if (!wants.length) return [];
      const settled = await c.said.settledBy(wants.map((k) => k.seq));
      const here: Ctx = { ...c, product: p.id };
      // One whose folder is gone can't say how it went there.
      const nodes = (await readBusiness(here, p.name).catch(() => null))?.nodes ?? [];
      return wants.flatMap((k): Use[] => {
        const at = made(settled.get(k.seq)?.says ?? "", p.id, "idea");
        const n = at ? nodes.find((x) => x.at === at) : undefined;
        return n ? [{ business: p.name, at: n.at, is: n.is ?? "going", reached: furthest(n) }] : [];
      });
    }),
  );
  return found.flat();
};

interface Facts {
  c: Ctx;
  t: Thinking;
  branches: Branch[];
  assets: Asset[];
  requests: AgentRequest[];
  outcomes: Outcome[];
  turns: Turns;
  // Set when one was used somewhere else, and what was said when it came here.
  came: Map<Address, { from: string; says: string }>;
  also: Map<Address, Address>;
  people: boolean;
  today: string;
}

const gather = async (c: Ctx): Promise<Facts> => {
  const people = allows(c.from.people, c.product);
  const [t, pages, assets, requests, outcomes, turns, joined] = await Promise.all([
    readThinking(c.gtm, c.product),
    c.gtm.truth.pages(c.product),
    c.gtm.assets.list(c.product),
    c.gtm.requests.list(c.product),
    c.gtm.outcomes.list(c.product),
    turnsIn(c),
    c.said.wants(c.product, ["reuse", "combine"]),
  ]);
  const settled = await c.said.settledBy(joined.map((k) => k.seq));
  const came = new Map<Address, { from: string; says: string }>();
  const also = new Map<Address, Address>();
  for (const k of joined) {
    const says = settled.get(k.seq)?.says ?? "";
    const at = made(says, c.product, "idea");
    if (!at || k.s.is !== "want") continue;
    const text = (v: unknown) => (typeof v === "string" ? v : "");
    if (k.s.act === "reuse") came.set(at, { from: text(k.s.input?.from), says });
    else also.set(at, text(k.s.input?.with));
  }
  // With no page yet, there's nothing it is now.
  const branches = pages.pages.length ? await namedBranches(c.gtm, c.product) : [];
  return { c, t, branches, assets, requests, outcomes, turns, came, also, people, today: localDay() };
};

const live = (r: AgentRequest) => r.status === "running" || r.status === "open";
const workAt = (space: string, id: number) => addressOf(space, "work", String(id));
// Runs that are about these addresses: asked on them, or filling their list.
const runsOn = (f: Facts, ids: number[], ats: Address[], card: string): AgentRequest[] =>
  f.requests.filter((r) => ids.includes(r.id) || (card && r.instruction.startsWith(fillPrefix(card))) || ats.some((a) => names(r.instruction, a)));

const seenOn = (f: Facts, idea: IdeaRead | null, b: Branch | null, runs: AgentRequest[]): Partial<Record<StepId, Seen>> => {
  const space = f.c.product;
  const out: Partial<Record<StepId, Seen>> = {};
  const pages = idea ? backing(idea) : null;
  const copy = b ? f.assets.filter((a) => a.gtm === b.id || (b.main && a.gtm === null)) : [];
  const version = b ? addressOf(space, "version", b.id) : "";
  // Found: people saying they have it, or pages that back it.
  const people = b ? Math.max(b.found, b.people) : 0;
  if (people) out.found = { n: people, says: `${plural(people, "person", "people")} found`, shows: [version] };
  else if (pages?.for) out.found = { n: pages.for, says: `${plural(pages.for, "page")} back it`, shows: (idea?.evidence ?? []).filter((e) => !e.away && e.way === "for" && e.check?.state === "found").map((e) => e.at) };
  const made = [...copy.map((a) => addressOf(space, "copy", a.id)), ...runs.flatMap((r) => (r.made ?? []).filter((m) => !m.asks).map((m) => m.at))];
  if (made.length) out.made = { n: made.length, says: `${plural(made.length, "thing")} made`, shows: made };
  const out_ = copy.filter((a) => a.delivered || a.published || a.items.some((i) => i.delivered));
  if (out_.length || b?.since) out.out = { n: Math.max(1, out_.length), says: b?.since ? `Out since ${b.since.slice(0, 10)}` : `${plural(out_.length, "thing")} out`, shows: out_.length ? out_.map((a) => addressOf(space, "copy", a.id)) : [version] };
  if (b) {
    const ids = new Set(copy.map((a) => a.id));
    const mine = f.outcomes.filter((o) => o.asset && ids.has(o.asset));
    const answered = mine.filter((o) => HEARD.includes(o.kind)).reduce((n, o) => n + countOf(o), 0) + (mine.some((o) => HEARD.includes(o.kind)) ? 0 : HEARD.reduce((n, k) => n + (b.results[k] ?? 0), 0));
    if (answered) out.heard = { n: answered, says: `${plural(answered, "answer")} back`, shows: [...new Set(mine.filter((o) => HEARD.includes(o.kind)).map((o) => addressOf(space, "copy", o.asset ?? "")))].concat(version) };
    const paid = mine.filter((o) => MONEY_KINDS.includes(o.kind));
    const count = paid.reduce((n, o) => n + countOf(o), 0) || (b.results.payment ?? 0);
    const money = paid.reduce<Record<string, number>>((m, o) => (o.currency ? { ...m, [o.currency]: (m[o.currency] ?? 0) + o.value } : m), {});
    if (count) out.paid = { n: count, says: Object.entries(money).map(([cur, v]) => moneyWords(cur, v)).join(", ") || plural(count, "payment"), shows: [...new Set(paid.map((o) => addressOf(space, "copy", o.asset ?? ""))), version].filter((a) => !a.endsWith("/")) };
  }
  return out;
};

const onIt = (f: Facts, runs: AgentRequest[]): Node["on"] => {
  const r = runs.filter(live).sort((a, b) => (a.status === "running" ? -1 : 1) - (b.status === "running" ? -1 : 1) || b.id - a.id)[0];
  if (!r) return null;
  const waiting = r.status === "open";
  return { by: waiting ? "" : r.agent, at: workAt(f.c.product, r.id), says: waiting ? (r.queued ? "Waiting its turn." : "Waiting for an agent to take it.") : clip(r.progress || "Started.", 120), waiting };
};

const costOf = (runs: AgentRequest[]) => cents(runs.reduce((n, r) => n + (r.costUsd ?? 0), 0));
const madeBy = (f: Facts, runs: AgentRequest[], b: Branch | null): Node["made"] => {
  const space = f.c.product;
  const copy = b ? f.assets.filter((a) => a.gtm === b.id).map((a) => ({ at: addressOf(space, "copy", a.id), kind: "copy", name: a.shown.title || a.id })) : [];
  const made = runs.flatMap((r) => (r.made ?? []).filter((m) => !m.asks).map((m) => ({ at: m.at, kind: partsOfAddress(m.at).kind, name: m.says })));
  return [...new Map([...copy, ...made].map((x) => [x.at, x])).values()];
};

interface One {
  at: Address;
  name: string;
  says: string;
  from: string;
  idea: IdeaRead | null;
  b: Branch | null;
}
const forkNode = (f: Facts, x: One): Node => {
  const space = f.c.product;
  const version = x.b ? addressOf(space, "version", x.b.id) : null;
  const card = x.b?.finding?.card ?? "";
  const runs = runsOn(f, x.idea?.work ?? [], [x.at, ...(version ? [version] : [])].filter((a) => a !== addressOf(space)), card);
  const life = lifeAt(f.turns, [x.at, version === x.at ? null : version]);
  // Put away, or dropped as a version, is stopped too; taken in shows in the file.
  const gone = x.idea?.away ?? (x.b?.status === "killed" ? { why: "Stopped.", by: "" } : null);
  const is: Standing = x.b?.status === "merged" ? "taken" : gone ? "stopped" : life.is;
  const ended: Node["ended"] = is === "taken" ? { how: "kept", why: x.b?.merged?.why || life.why || "It's part of the business now.", by: x.b?.merged?.by ?? life.by } : is === "stopped" ? { how: "stopped", why: gone?.why ?? life.why, by: gone?.by ?? life.by } : null;
  const main = x.b?.main === true;
  const steps = stepsOf(seenOn(f, x.idea, x.b, runs));
  const can = main
    ? ["branch", "idea", "work"]
    : ((may) => [
        ...may("branch", x.idea ? "fork-idea" : "branch"),
        ...(x.idea && !x.b && !ended && is !== "paused" ? ["try"] : []),
        ...may("take-in", "take-in"),
        ...may("keep-running", "keep-running"),
        ...may("pause", "pause-fork"),
        ...may("resume", "resume-fork"),
        ...may("stop", "stop-fork"),
        ...may("bring-back", "bring-back"),
        ...may("combine", "combine"),
        ...(is === "stopped" ? [] : may("reuse", "save-play")),
        ...may("work", "work"),
      ])((change: Change, act: string) => (refused(is, change) ? [] : [act]));
  return {
    at: x.at, kind: "fork", name: clip(x.name, 80), says: clip(x.says, 280), from: x.from, version,
    steps,
    on: ended || is === "paused" ? null : onIt(f, runs),
    cost: costOf(runs), made: madeBy(f, runs, x.b), ended,
    // Kept running for good, or paused: nothing to judge.
    verdict: ended || !x.b || is !== "going" ? null : verdictOf(x.b, f.today),
    can,
    ...(main ? {} : { is, proof: proofOf(steps), came: f.came.get(x.at) ?? null, also: f.also.get(x.at) ?? null, ...(is === "standing" || life.for ? { for: life.for } : {}) }),
  };
};

const holder = (at: Address, kind: "business" | "want", name: string, says: string, from: string, forks: Node[], extra: Partial<Node> = {}): Node => ({
  at, kind, name: clip(name, 80), says: clip(says, 280), from, version: null, steps: together(forks), on: null,
  cost: cents(forks.reduce((n, x) => n + x.cost, 0)), made: [], ended: null, verdict: null, can: [], ...extra,
});

// Every fork of one business, and the goals over them. `root`: the business node's address.
const nodesOf = (f: Facts, root: Address): Node[] => {
  const space = f.c.product;
  const tried = new Map(f.t.ideas.flatMap((i) => (i.tried ? [[partsOfAddress(i.tried).id, i] as const] : [])));
  const at = new Set([...f.t.ideas.map((i) => i.at), ...f.branches.map((b) => addressOf(space, "version", b.id))]);
  const ideas = f.t.ideas.map((i) => {
    const b = i.tried ? (f.branches.find((x) => x.id === partsOfAddress(i.tried ?? "").id) ?? null) : null;
    // Grown from something with no node of its own (a step, something brought in): under its goal or the business.
    return forkNode(f, { at: i.at, name: i.name, says: i.says, idea: i, b, from: i.from && at.has(i.from) ? i.from : (i.goal ?? root) });
  });
  const main = f.branches.find((b) => b.main);
  const mainAt = main ? addressOf(space, "version", main.id) : "";
  const own = f.branches.filter((b) => !tried.has(b.id)).map((b) =>
    forkNode(f, { at: addressOf(space, "version", b.id), name: b.main ? "What it is now" : b.name, says: b.offer.price || b.verdict.says || "", idea: null, b, from: b.main ? root : mainAt || root }),
  );
  const goals = f.t.goals.map((g) => {
    const mine = ideas.filter((n) => n.from === g.at || f.t.ideas.find((i) => i.at === n.at)?.goal === g.at);
    const runs = runsOn(f, g.work, [g.at], "");
    return holder(g.at, "want", g.says, g.says, root, mine, {
      on: g.away ? null : onIt(f, runs),
      cost: cents(mine.reduce((n, x) => n + x.cost, 0) + costOf(runs)),
      ended: g.away ? { how: "stopped", why: g.away.why, by: g.away.by } : null,
      can: g.away ? ["bring-back"] : ["explore", "idea", "hand-over", "put-away"],
    });
  });
  return [...goals, ...ideas, ...own];
};

// What only a look at them works out: what taking each in would change, and where each was used again.
const filled = async (c: Ctx, nodes: Node[]): Promise<Node[]> => {
  const space = c.product;
  return Promise.all(
    nodes.map(async (n) => {
      if (n.kind !== "fork" || n.is === undefined) return n;
      const uses = await usesOf(c, [n.at]);
      const version = n.version ? partsOfAddress(n.version).id : null;
      const takes = refused(n.is, "take-in") || !version ? undefined : await c.gtm.truth.takings(space, version).catch(() => undefined);
      return { ...n, ...(takes ? { takes } : {}), ...(uses.length ? { uses } : {}) };
    }),
  );
};
// One business: what it is now, what forked from it, and its open wants.
export const readBusiness = async (c: Ctx, name: string): Promise<WantRead> => {
  const f = await gather(c);
  const root = addressOf(c.product);
  const nodes = nodesOf(f, root);
  const business = holder(root, "business", name, "", "", nodes.filter((n) => n.kind === "fork" && !n.ended), { can: ["goal", "branch", "work"] });
  return { level: "business", at: root, says: name, nodes: inTree([business, ...nodes]) };
};
// One goal and every fork of it, however deep.
export const readWant = async (c: Ctx, seq: number): Promise<WantRead | null> => {
  const f = await gather(c);
  const g = f.t.goals.find((x) => x.seq === seq);
  if (!g) return null;
  const all = nodesOf(f, addressOf(c.product));
  const under = new Set([g.at]);
  // An idea grown from one under this goal is under it too.
  for (let more = true; more; ) {
    more = false;
    for (const n of all) {
      if (under.has(n.at) || !under.has(n.from)) continue;
      under.add(n.at);
      more = true;
    }
  }
  const nodes = all.filter((n) => under.has(n.at)).map((n) => (n.at === g.at ? { ...n, from: "" } : n));
  return { level: "want", at: g.at, says: g.says, nodes: inTree(nodes) };
};

const living = (r: WantRead) => r.nodes.filter((n) => n.kind === "fork" && !n.ended && n.name !== "What it is now").length;
export const forkThing = (at: Address, r: WantRead): Draft => {
  const wants = r.nodes.filter((n) => n.kind === "want" && !n.ended).length;
  return {
    at, kind: "forks", name: clip(r.says || "Everything", 140),
    says: `${r.level === "everything" ? "Every business. " : ""}${plural(living(r), "fork")} going${wants && r.level !== "want" ? `, ${plural(wants, "want")} open` : ""}.`,
    data: r as unknown as Record<string, unknown>,
  };
};

const nameOf = async (c: Ctx) => (await c.gtm.truth.list()).find((p) => p.id === c.product)?.name ?? c.product;

export const FORKS: Kind = {
  id: "forks", one: "Forks", many: "Wants and their forks", says: "A want and the ways being tried for it, each with how far the world has taken it. One for each goal, one for the business, and with no business, everything.", asked: true,
  async list(c) {
    const read = await readBusiness(c, await nameOf(c));
    const business = { ...read, nodes: await filled(c, read.nodes) };
    const goals = business.nodes.filter((n) => n.kind === "want");
    const wants = await Promise.all(goals.map((g) => readWant(c, Number(partsOfAddress(g.at).id))));
    const full = await Promise.all(wants.map(async (w) => (w ? { ...w, nodes: await filled(c, w.nodes) } : null)));
    return [forkThing(addressOf(c.product, "forks", "business"), business), ...full.flatMap((w) => (w ? [forkThing(addressOf(c.product, "forks", partsOfAddress(w.at).id), w)] : []))];
  },
  async across(cs) {
    const all = await Promise.all(cs.map(async (c) => readBusiness(c, await nameOf(c)).catch(() => null)));
    const nodes = all.flatMap((r) => r?.nodes ?? []);
    return [forkThing("~/forks/everything", { level: "everything", at: "", says: "Everything", nodes })];
  },
};
