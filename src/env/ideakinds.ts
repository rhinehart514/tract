// Goals, ideas and evidence as the things every client is shown (src/env/ideas.ts reads them back).

import { money, siteOf, workOut } from "../core/ideas.ts";
import type { AgentRequest } from "../core/types.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Link, State } from "../protocol/types.ts";
import { canDo } from "./acts.ts";
import { handedMore, handedState, handedValues, handInput, progressWords, readHanded, type Handed } from "./handover.ts";
import { backing, readThinking, type Base, type EvidenceRead, type GoalRead, type IdeaRead, type Thinking } from "./ideas.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows, type GrantedPack } from "./said.ts";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const AWAY: State = { id: "away", label: "Put away", tone: "quiet" };
const working = (ids: number[], rs: AgentRequest[]): AgentRequest | undefined => rs.find((r) => ids.includes(r.id) && (r.status === "running" || r.status === "open"));
interface All extends Thinking {
  requests: AgentRequest[];
  versions: Set<string>;
  handed: Map<string, Handed>;
  packs: GrantedPack[];
}
// Read once per look, however many kinds ask.
const reads = new WeakMap<Ctx, Promise<All>>();
const allOf = (c: Ctx): Promise<All> => {
  let r = reads.get(c);
  if (!r)
    reads.set(c, (r = (async () => {
      const t = await readThinking(c.gtm, c.product);
      if (!t.goals.length && !t.ideas.length) return { ...t, requests: [], versions: new Set<string>(), handed: new Map<string, Handed>(), packs: [] };
      const [requests, branches, handed, packs] = await Promise.all([c.gtm.requests.list(c.product), t.ideas.some((i) => i.tried) ? c.gtm.branches(c.product) : [], readHanded(c.gtm, c.product, t.goals), c.said.packs()]);
      return { ...t, requests, handed, packs, versions: new Set(branches.map((b) => addressOf(c.product, "version", b.id))) };
    })()));
  return r;
};

// Where a run on it is, to follow it or stop it.
const doing = (x: Base, r: AgentRequest | undefined): Link[] => (r ? [{ as: "an agent is on it", to: addressOf(partsOfAddress(x.at).space, "work", String(r.id)), name: "follow it or stop it" }] : []);

// What's quoted from something brought in is seen by whoever may see what was brought in.
const shown = (c: Ctx, es: EvidenceRead[]): EvidenceRead[] => live(es.filter((e) => e.record === undefined || allows(c.from.people, c.product)));
const evidenceThing = (e: EvidenceRead): Draft => {
  const there = e.record !== undefined ? "record" : "page";
  const ok = e.check?.state;
  const state: State = e.away ? AWAY : !e.check ? { id: "unchecked", label: "Not checked yet", tone: "wait" } : ok === "found" ? { id: e.way, label: e.way === "for" ? "For it" : "Against it", tone: e.way === "for" ? "good" : "bad" } : ok === "missing" ? { id: "missing", label: `The ${there} doesn't say this, so it doesn't count`, tone: "bad" } : { id: "unread", label: "Couldn't be checked, so it doesn't count", tone: "quiet" };
  return {
    at: e.at, kind: "evidence", name: e.says, says: `“${e.words}”`, day: e.day, by: e.by, state,
    more: [...(ok === "unread" && e.check?.why ? [`Tract tried the ${there}: ${e.check.why}.`] : []), ...(e.away ? [`Put away by ${e.away.by}: ${e.away.why}`] : [])],
    values: [{ id: "way", label: "Brought as", value: e.way === "for" ? "for it" : "against it" }, { id: "site", label: "From", value: e.url ? siteOf(e.url) : (e.source?.name ?? "Something taken out") }, ...(e.source ? [{ id: "brought", label: "Brought in by", value: e.source.by }] : [])],
    links: [{ as: "about", to: e.idea, name: "The idea" }, ...(e.record && e.source ? [{ as: "quoted from", to: e.record, name: e.source.name }] : [])],
    ...(e.url ? { open: { label: `Read it on ${siteOf(e.url)}`, url: e.url } } : {}),
    can: [canDo(e.away ? "bring-back" : "put-away")],
  };
};
const ideaThing = (x: IdeaRead, all: All): Draft => {
  const b = backing(x);
  const tried = x.tried !== null && all.versions.has(x.tried);
  const busy = working(x.work, all.requests);
  const counts = [b.for ? `${b.for} for` : "", b.against ? `${b.against} against` : "", b.own.for ? `${b.own.for} of your records for` : "", b.own.against ? `${b.own.against} of your records against` : ""].filter(Boolean).join(", ");
  const [pro, con] = [b.for + b.own.for, b.against + b.own.against];
  const state: State = x.away ? AWAY : tried ? { id: "tried", label: "Being tried", tone: "good" } : busy ? { id: "working", label: busy.status === "open" ? "Waiting for an agent" : "An agent is checking it", tone: "wait" } : counts ? { id: con > pro ? "against" : "backed", label: counts, tone: con > pro ? "bad" : "quiet" } : { id: "guess", label: "Only a guess so far", tone: "wait" };
  const from = all.ideas.find((y) => y.at === x.from);
  const goal = all.goals.find((g) => g.at === x.goal);
  const links: Link[] = [...(goal ? [{ as: "for", to: goal.at, name: clip(goal.says, 120) }] : []), ...(from ? [{ as: "grew from", to: from.at, name: from.name }] : x.from ? [{ as: "came from", to: x.from, name: "What was brought in" }] : []), ...(tried && x.tried ? [{ as: "being tried as", to: x.tried, name: x.name }] : []), ...doing(x, busy)];
  return {
    at: x.at, kind: "idea", name: x.name, says: x.says, day: x.day, by: x.by, state,
    more: [...(x.away ? [`Put away by ${x.away.by}: ${x.away.why}`] : [])],
    values: [
      { id: "who", label: "Who it's for", value: x.who },
      { id: "pays", label: "Why they'd pay", value: x.pays },
      { id: "price", label: "What it costs them", value: x.price ?? null },
      { id: "wrong", label: "Wrong if", value: x.wrong_if },
      { id: "for", label: "Pages for it", value: b.for },
      { id: "against", label: "Pages against it", value: b.against },
      ...(b.own.for || b.own.against ? [{ id: "own-for", label: "Your own records for it", value: b.own.for }, { id: "own-against", label: "Your own records against it", value: b.own.against }] : []),
      ...(x.sums ? [
        { id: "left", label: "Left in the first month, if the guesses hold", value: workOut(x.sums).left, unit: "$" },
        ...(["people", "buy", "price", "cost"] as const).map((k) => ({ id: `sum-${k}`, label: { people: "People reached in a month", buy: "Who'd buy, in 100", price: "Each pays", cost: "Cost that month" }[k], value: x.sums?.[k] ?? 0, ...(k === "price" || k === "cost" ? { unit: "$" } : {}) })),
        { id: "because", label: "Where those numbers come from", value: x.sums.because ? `${x.sums.by}: ${x.sums.because}` : `${x.sums.by} didn't say` },
      ] : []),
    ],
    ...(links.length ? { links } : {}),
    can: x.away ? [canDo("bring-back")] : [...(tried ? [canDo("challenge")] : b.for ? [canDo("try"), canDo("challenge")] : [canDo("challenge"), canDo("try")]), canDo("evidence"), canDo("assume"), canDo("idea"), canDo("put-away")],
  };
};
const goalThing = (g: GoalRead, all: All): Draft => {
  const mine = all.ideas.filter((i) => i.goal === g.at && !i.away);
  const tried = mine.filter((i) => i.tried && all.versions.has(i.tried)).length;
  const busy = working(g.work, all.requests);
  const last = all.requests.filter((r) => g.work.includes(r.id)).sort((a, b) => b.id - a.id)[0];
  const h = all.handed.get(g.at);
  const going = h?.is === "going";
  const give = canDo("hand-over");
  const handOver = { ...give, ...(give.input ? { input: handInput(give.input, all.packs) } : {}) };
  const state: State = g.away ? AWAY : h && h.is !== "stopped" ? (going && busy?.status === "running" ? { id: "handed", label: "An agent is on it", tone: "wait" } : handedState(h)) : busy ? { id: "working", label: busy.status === "open" ? "Waiting for an agent" : "An agent is looking", tone: "wait" } : last?.status === "failed" ? { id: "failed", label: "The last look didn't finish", tone: "bad" } : { id: "open", label: "Open", tone: "quiet" };
  return {
    at: g.at, kind: "goal", name: clip(g.says, 140), day: g.day, by: g.by, state,
    says: h && h.is !== "stopped" && !g.away ? `${progressWords(h)}, ${money(h.spent)} of ${money(h.spend)} spent.${going ? "" : " Hand it over again to go on."}` : mine.length ? `${plural(mine.length, "idea")}${tried ? `, ${tried} being tried` : ""}.` : busy ? (busy.status === "running" ? busy.progress || "Starting." : "The next agent that connects picks it up.") : "No ideas yet.",
    more: [...(g.says.length > 140 ? [g.says] : []), ...(h && !g.away ? handedMore(h, all.packs) : []), ...(g.away ? [`Put away by ${g.away.by}: ${g.away.why}`] : []), ...(!busy && last?.response ? [last.response] : [])],
    ...(h ? { values: handedValues(h) } : {}),
    ...(busy ? { links: doing(g, busy) } : {}),
    can: g.away ? [canDo("bring-back")] : [...(going ? [...(busy ? [] : [canDo("round")]), canDo("take-back")] : mine.length || h ? [handOver] : []), canDo("explore"), ...(going || mine.length || h ? [] : [handOver]), canDo("idea"), canDo("put-away")],
  };
};
// What's in front of you first, what was put away last.
const live = <T extends Base>(xs: T[]): T[] => [...xs.filter((x) => !x.away), ...xs.filter((x) => x.away)];

export const GOALS: Kind = {
  id: "goal", one: "Goal", many: "What you want", says: "Something a person wants to happen, kept with everything done about it until it's put away.",
  list: async (c) => { const all = await allOf(c); return live(all.goals).map((g) => goalThing(g, all)); },
  inside: async (c, id) => {
    const all = await allOf(c);
    const g = all.goals.find((x) => String(x.seq) === id);
    return g ? [{ kind: "idea", things: live(all.ideas.filter((i) => i.goal === g.at)).map((i) => ideaThing(i, all)) }] : [];
  },
};
export const IDEAS: Kind = {
  id: "idea", one: "Idea", many: "Ideas", says: "One way a business could go: who it's for, why they'd pay, and what would show it's wrong. A guess until pages back it.",
  list: async (c) => { const all = await allOf(c); return live(all.ideas).map((i) => ideaThing(i, all)); },
  inside: async (c, id) => {
    const all = await allOf(c);
    const x = all.ideas.find((i) => String(i.seq) === id);
    if (!x) return [];
    const grew = all.ideas.filter((i) => i.from === x.at);
    return [{ kind: "evidence", things: shown(c, x.evidence).map(evidenceThing) }, ...(grew.length ? [{ kind: "idea", things: live(grew).map((i) => ideaThing(i, all)) }] : [])];
  },
};
export const EVIDENCE: Kind = {
  id: "evidence", one: "Piece of evidence", many: "What pages say", says: "Words quoted from a page, for or against an idea. It counts once Tract has opened the page and found them.",
  list: async (c) => (await allOf(c)).ideas.flatMap((i) => shown(c, i.evidence).map(evidenceThing)),
};
// How a business with nothing to read yet is doing: what it's working out. Null when it isn't.
export const exploring = async (c: Ctx): Promise<{ says: string; state: State } | null> => {
  const all = await allOf(c);
  const [goals, ideas] = [all.goals.filter((g) => !g.away), all.ideas.filter((i) => !i.away)];
  if (!goals.length && !ideas.length) return null;
  const tried = ideas.filter((i) => i.tried && all.versions.has(i.tried)).length;
  const backed = ideas.filter((i) => backing(i).for > 0).length;
  const busy = all.requests.some((r) => r.status === "running" && [...goals, ...ideas].some((x) => x.work.includes(r.id)));
  return {
    says: ideas.length ? `${plural(ideas.length, "idea")}, ${backed === 0 ? "none backed by a page yet" : `${backed} backed by at least one page`}${tried ? `, ${tried} being tried` : ""}.` : `Working out: ${clip(goals[0]?.says ?? "", 160)}`,
    state: { id: "exploring", label: busy ? "An agent is looking" : "Working it out", tone: "wait" },
  };
};
