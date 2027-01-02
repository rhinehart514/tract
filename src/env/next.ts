// `next`: the moves worth making now, across every business or in one (src/core/moves.ts ranks them).
// This gathers what's true from everything Tract holds; a move is a thing like any other, so a person's
// screen and an agent's `look` read the same ones.

import { SMALLEST_RUN_USD } from "../canvas/budget.ts";
import { brandsOn, type BrandId } from "../core/brands.ts";
import { addDays } from "../core/dates.ts";
import { readFlow } from "../core/flow.ts";
import { startsFrom } from "../core/growth.ts";
import { movesOf, isLostAsk, type Facts, type Move, type Press } from "../core/moves.ts";
import type { AgentRequest } from "../core/types.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { State } from "../protocol/types.ts";
import { builtHere } from "./business.ts";
import { askFor } from "../core/found.ts";
import { flowsIn } from "./flows.ts";
import { setAside } from "./forks.ts";
import { fixes, WORKED } from "./growth.ts";
import { readThinking } from "./ideas.ts";
import { asksWaiting, partName, waitingFacts, type Ctx, type Draft, type Kind, type RunPort } from "./kinds.ts";
import { MORNING } from "./morning.ts";
import { verdictOf } from "../core/forks.ts";
import { onIt, waitsOn } from "../core/objectives.ts";
import { allows } from "./said.ts";
import { beforeWords, signalsOf, toPost } from "./wakes.ts";

// A piece of work this recent means somebody has looked at it.
const LOOKED = 7;
const HISTORY_DAYS = 7;

const breakId = (s: { day: string; source: string; metric: string }) => `${s.day} ${s.source} ${s.metric}`;

const onSomething = (requests: AgentRequest[], at: string, today: string): boolean =>
  requests.some((r) => r.instruction.includes(at) && (r.status === "open" || r.status === "running" || r.status === "paused" || (r.status === "done" && r.createdAt.slice(0, 10) >= addDays(today, -LOOKED))));

const factsOf = async (c: Ctx, run: RunPort, name: string): Promise<Omit<Facts, "agents">> => {
  const P = c.product;
  const people = allows(c.from.people, P);
  const [h, waits, asks, post, requests, thinking, sent, flows, worked, stopped, pages, drawn, built] = await Promise.all([
    c.happened(),
    waitingFacts(c, run),
    asksWaiting(c),
    toPost(c),
    c.gtm.requests.list(P),
    readThinking(c.gtm, P),
    MORNING.find((k) => k.id === "sent")?.list(c) ?? Promise.resolve([]),
    fixes(c),
    WORKED.list(c),
    setAside(c),
    c.gtm.truth.pages(P),
    flowsIn(c),
    builtHere(c),
  ]);
  const today = h.today;

  // ---- numbers that moved
  const shift = (s: (typeof h.shifts)[number]) => {
    const at = addressOf(P, "break", breakId(s));
    const shipped = h.history.filter((x) => x.day < s.day && x.day >= addDays(s.day, -HISTORY_DAYS)).length;
    return {
      space: P, business: name, at, what: `${s.source} ${s.metric}`, day: s.day, before: s.before, after: s.after,
      where: s.where.slice(0, 3).map((w) => ({ name: partName(w.about), before: w.before, after: w.after })),
      shipped, near: s.near.slice(0, 3).map((x) => ({ at: addressOf(P, "change", x.id), name: x.says })),
      onIt: onSomething(requests, at, today) || (s.after < s.before && s.since.length > 0) || asks.some((a) => a.asks?.on === at),
    };
  };
  const shifts = h.shifts.map(shift);

  // Where whoever this is for came from, when everybody in its drawing starts at the one named place.
  const places = new Map(drawn.flows.map((f) => {
    try {
      const at = startsFrom(readFlow(f.on?.text ?? f.text)).map((b) => brandsOn(b)[0] ?? null);
      return [f.id, new Set(at).size === 1 ? (at[0] ?? null) : null] as const;
    } catch {
      return [f.id, null] as const; // can't be read, so it says nothing of where anybody came from
    }
  }));
  const flowOf = new Map(drawn.items.map((i) => [String(i.id), i.flow]));
  const cameFrom = (t: Draft): { place?: BrandId } => {
    for (const at of [t.asks?.on, ...(t.links ?? []).map((l) => l.to)]) {
      const p = at ? partsOfAddress(at) : null;
      const place = p?.kind === "flow" ? places.get(p.id ?? "") : p?.kind === "step" ? places.get(flowOf.get(p.id ?? "") ?? "") : null;
      if (place) return { place };
    }
    return {};
  };

  // ---- what waits, shaped for folding
  const lostOnIt = requests.some((r) => isLostAsk(r.instruction) && (r.status === "open" || r.status === "running"));
  const waiting = waits.flatMap(({ t, thing }) => {
    if (lostOnIt && t.id.startsWith("fact-lost-")) return [];
    const found = t.ref?.signals?.length ?? (t.ref?.signal === undefined ? 0 : 1);
    return [{
      space: P, business: name, at: thing.at, id: t.id, kind: t.kind, title: t.title, sub: t.sub,
      shows: thing.waits?.plan.shows ?? thing.more?.join("\n\n") ?? "", digest: thing.waits?.digest ?? null, ...(thing.waits ? { act: thing.waits.plan.act } : {}),
      tidy: t.tidy === true || t.id.startsWith("run-"),
      people: found, listed: t.ref?.listed?.length ?? 0, drafted: t.ref?.asset ? Math.max(1, found - (t.ref.undrafted?.length ?? 0)) : 0, by: "", own: false,
    }];
  });
  const sigs = people && (post.length || asks.some((a) => a.asks?.act === "go-on")) ? await signalsOf(c.gtm, P) : null;
  const before = async (id: unknown) => {
    const item = sigs && typeof id === "number" ? await c.gtm.flows.item(id) : null;
    return sigs && item ? beforeWords(c.gtm, item, sigs) : {};
  };
  const asked = await Promise.all(asks.map(async (a) => {
    // A flow waiting with words written for somebody is a message to read, not an agent's idea.
    const said = a.asks?.act === "go-on" ? (a.asks.input as { words?: string; who?: string; item?: number }) : {};
    return {
      ...(said.words ? await before(said.item) : {}),
      space: P, business: name, at: a.at, id: "ask", kind: said.words ? "message" : "ask", title: said.words ? `To ${said.who ?? "them"}: “${said.words}”` : a.name, sub: "", shows: a.waits?.plan.shows ?? "",
      digest: a.waits?.digest ?? null, tidy: false, people: 0, listed: 0, drafted: 0, by: a.by?.name ?? "An agent", own: a.by?.is === "person", ...cameFrom(a),
    };
  }));
  const stepIn = (p: Draft): number | undefined => ((n) => (n ? Number(n) : undefined))((p.links ?? []).map((l) => partsOfAddress(l.to)).find((x) => x.kind === "step")?.id);
  const toSend = await Promise.all(post.map(async (p) => ({
    ...(await before(stepIn(p))), space: P, business: name, at: p.at, id: p.at, kind: "post", title: p.name, sub: "", shows: String(p.values?.find((v) => v.id === "words")?.value ?? p.says), digest: null, tidy: false, people: 0, listed: 0, drafted: 0, by: "", own: false, ...cameFrom(p) })));

  // ---- wants nothing is trying
  const versions = new Set(pages.pages.map((p) => p.id));
  const done = new Set(thinking.goals.filter((g) => g.phase === "done").map((g) => g.at));
  const wants = thinking.goals.filter((g) => !g.away && g.phase === "open" && !waitsOn(g, (w) => done.has(w)).length).map((g) => {
    const ideas = thinking.ideas.filter((i) => i.goal === g.at);
    const live = ideas.filter((i) => !i.away && (stopped.get(i.at) ?? "standing") === "standing").length;
    const work = [...g.work, ...ideas.flatMap((i) => i.work)];
    const busy = requests.some((r) => work.includes(r.id) && (r.status === "running" || r.status === "open" || r.status === "paused")) || asks.some((a) => a.asks?.on === g.at) || onIt(g, Date.now()) !== null;
    // One with a measure, a day or money is worked on as it is: it needs no approach.
    const plain = Boolean(g.measure || g.due || g.money !== null);
    return { space: P, business: name, at: g.at, says: g.says, day: g.day, forks: ideas.length, live, busy, ...(plain ? { plain } : {}), ...(g.due ? { due: g.due } : {}) };
  });

  // ---- versions that can be judged
  const tried = new Map(thinking.ideas.flatMap((i) => (i.tried ? [[partsOfAddress(i.tried).id, i] as const] : [])));
  const branches = versions.size > 1 ? await c.gtm.branches(P) : [];
  const judged = branches.flatMap((b): Facts["judged"] => {
    const idea = tried.get(b.id);
    const at = idea?.at ?? addressOf(P, "version", b.id);
    if (stopped.has(at) || stopped.has(addressOf(P, "version", b.id)) || idea?.away) return [];
    const v = verdictOf(b, today);
    if (!v || v.call === "wait") return [];
    const due = v.call === "stop" && b.recommend?.act !== "kill";
    const press: Press[] = v.call === "keep" ? [{ is: "want", space: P, act: "take-in", on: at, input: {} }] : due ? [] : [{ is: "want", space: P, act: "stop-fork", on: at, input: { why: v.says.slice(0, 300) } }];
    return [{ space: P, business: name, at, name: `“${b.name}” for ${name}`, call: due ? "due" : v.call === "keep" ? "keep" : "stop", says: v.says, press }];
  });

  // ---- people written to
  const posted = people ? sent.map((s) => ({ space: P, business: name, at: s.at, who: s.name, on: s.day ?? today })) : [];

  // ---- flows with something to fix
  const flowing = flows.flatMap((f): Facts["flows"] => {
    if (f.fix === "unwatched") return [];
    const answer = f.on.as === "answer" ? asked.find((a) => a.at === f.on.to) : undefined;
    const props = (f.can?.input as { properties?: Record<string, { default?: unknown }> } | undefined)?.properties ?? {};
    const input = Object.fromEntries(Object.entries(props).flatMap(([k, v]) => (v.default === undefined ? [] : [[k, v.default]])));
    const press: Press[] = answer?.digest ? [{ is: "answer", space: P, to: answer.at, digest: answer.digest, yes: true }] : f.press ? f.press.map((p) => ({ is: "want", space: P, on: f.on.to, ...p })) : f.can ? [{ is: "want", space: P, act: f.can.act, on: f.on.to, input }] : [];
    return [{ space: P, business: name, fix: f.fix, name: f.name, says: f.says, weight: f.weight, at: f.on.to, press, ...(f.change ? { change: f.change } : {}) }];
  });
  // A yes a flow's money waits on is said once, by the flow's move.
  const used = new Set(flowing.flatMap((f) => f.press.flatMap((p) => (p.is === "answer" ? [p.to] : []))));

  const elsewhere = worked.filter((w) => w.state?.id === "worked").map((w) => {
    const can = w.can?.[0];
    const props = (can?.input as { properties?: Record<string, { default?: unknown }> } | undefined)?.properties ?? {};
    const input = Object.fromEntries(Object.entries(props).flatMap(([k, v]) => (v.default === undefined ? [] : [[k, v.default]])));
    const press: Press[] = can ? [{ is: "want", space: P, act: can.act, on: addressOf(P), input }] : [];
    return { space: P, business: name, at: w.at, name: w.name, says: w.says, press };
  });

  // Until something's drawn, what its own folder lacks is the thing to do, unless it was asked for already.
  const missing = built && !drawn.flows.length && !requests.some((r) => r.instruction.startsWith(askFor(built).ask) && r.status !== "failed") ? [{ space: P, business: name, built }] : [];

  return {
    today,
    missing,
    fells: shifts.filter((s) => s.after < s.before),
    roses: shifts.filter((s) => s.after > s.before),
    waits: [...waiting, ...asked.filter((a) => !used.has(a.at)), ...toSend],
    wants,
    judged,
    posted,
    flows: flowing,
    elsewhere,
  };
};

const agentsNow = async (c: Ctx, run: RunPort): Promise<Facts["agents"]> => {
  const t = await c.gtm.budget.today();
  return { can: run.runner() !== null, left: t.left < SMALLEST_RUN_USD ? 0 : t.left, daily: t.daily };
};
const merged = (all: Omit<Facts, "agents">[], agents: Facts["agents"], today: string): Facts => ({
  today: all[0]?.today ?? today,
  fells: all.flatMap((x) => x.fells), roses: all.flatMap((x) => x.roses), waits: all.flatMap((x) => x.waits), wants: all.flatMap((x) => x.wants),
  judged: all.flatMap((x) => x.judged), posted: all.flatMap((x) => x.posted), flows: all.flatMap((x) => x.flows), elsewhere: all.flatMap((x) => x.elsewhere), missing: all.flatMap((x) => x.missing), agents,
});

const SURE: Record<Move["sure"]["level"], State> = {
  known: { id: "known", label: "Known", tone: "good" },
  likely: { id: "likely", label: "Likely", tone: "quiet" },
  guess: { id: "guess", label: "A guess", tone: "wait" },
};
// Where it is: in its business, or "~" when it's about several.
const nextThing = (m: Move, rank: number): Draft => ({
  at: addressOf(m.space || "~", "next", m.id),
  kind: "next",
  name: m.move,
  says: m.why,
  state: SURE[m.sure.level],
  more: [m.sure.says, m.cost.says, ...(m.competes ? [m.competes] : []), ...m.items.map((i) => i.says)],
  values: [
    { id: "rank", label: "Place", value: rank },
    { id: "kind", label: "What it is", value: m.kind },
    { id: "cost", label: "Could cost", value: m.cost.usd, unit: "$" },
    ...(m.space ? [{ id: "product", label: "Where", value: m.space }] : []),
  ],
  links: m.rests.map((r) => ({ as: "rests on", to: r.at, name: r.name })),
  data: { ...m, rank },
});
const things = (f: Facts) => movesOf(f).map(nextThing);
const nameOf = async (c: Ctx) => (await c.gtm.truth.list()).find((p) => p.id === c.product)?.name ?? c.product;

export const nextKind = (run: RunPort): Kind => ({
  id: "next", one: "Next", many: "What to do next", asked: true,
  says: "The moves most worth making now, the first first: what to do, why now, what it rests on, what one press says, what it could cost and how sure it is. Worked out from what's true; nobody writes one.",
  async list(c) {
    const [f, agents] = await Promise.all([factsOf(c, run, await nameOf(c)), agentsNow(c, run)]);
    return things(merged([f], agents, f.today));
  },
  async across(cs) {
    const all = await Promise.all(cs.map(async (c) => factsOf(c, run, await nameOf(c)).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))))));
    const good = all.flatMap((x) => (x instanceof Error ? [] : [x]));
    // One that can't be read is left out. When none can, that's said: it isn't the same as nothing waiting.
    const broke = all.find((x) => x instanceof Error);
    if (broke && !good.length) throw broke;
    const first = cs[0];
    if (!first || !good.length) return [];
    return things(merged(good, await agentsNow(first, run), good[0]?.today ?? ""));
  },
});
