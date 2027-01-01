// What moves a flow (docs/adr/0042, docs/specs/flows.md). A pass takes in what happened, ties what came
// back to whoever it was about, takes each one as far as `next` says, asks a person where a box stops,
// and starts Tract's own agent on the work nobody else has taken. It can run twice at once, die anywhere
// and be a week late: every step is taken from the step that was read (flowstore.ts), and everything a
// pass needs is read again from the store.

import { createHash, randomUUID } from "node:crypto";
import type { Gtm } from "../app.ts";
import type { Grant } from "../canvas/budget.ts";
import { SMALLEST_RUN_USD } from "../canvas/budget.ts";
import type { AgentRunner } from "../canvas/runner.ts";
import { BUDGETS_USD, doing } from "../canvas/runner.ts";
import { noteJob } from "../canvas/schedule.ts";
import { addDays, daysFrom, localDay, shortDay } from "../core/dates.ts";
import { boxAt, filled, LISTED, next, outs, readFlow, ruleOf, setOff, walk, type Box, type Facts, type Flow, type Link, type Next, type Walker } from "../core/flow.ts";
import { atMs, type OutcomeKind } from "../core/outcomes.ts";
import { announces, startsFrom } from "../core/growth.ts";
import { isClock, isResult, sortOf, type Cost } from "../core/signals.ts";
import { wakeAsk, wakeHead, wakeOf } from "../core/wakes.ts";
import type { AgentRequest } from "../core/types.ts";
import { addressOf, newId } from "../protocol/client.ts";
import { readFlows, type FlowRead } from "./flows.ts";
import { itemOfRef, LIVE, refOfItem, TRACTS, type Item, type ItemState, type Wake } from "./flowstore.ts";
import { announce, MOST_HOPS } from "./growth.ts";
import type { Env } from "./index.ts";
import { saidAt, type Kept, type Speaker } from "./said.ts";
import { readRows } from "./rows.ts";
import { readSignals, type Sig } from "./signals.ts";
import { askGoOn, listAt, opensUp, postAfter, signalsOf, stopItem } from "./wakes.ts";

export interface FlowTick {
  product: string;
  flow: string;
  did: "took" | "moved" | "asked" | "stopped" | "agent" | "failed";
  says: string;
}

const HOUR = 3_600_000;
// Long enough for any pass, short enough that a process killed inside one doesn't hold things up.
const PASS_MS = 2 * 60_000;
// A flow ends itself going round long before this.
const MOST_STEPS = 200;
// A yes whose step never finished (Tract was killed) is taken as given after this long.
const YES_SETTLES_MS = 60_000;
const TRIES = 2;
const TRACT: Speaker = { key: TRACTS, who: { name: "Tract", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };

// What came back, and when it was folded in: kept beside the walker, so nothing is counted twice.
// `early`: they were heard from before the wait for it began.
type Tied = Walker & { tied?: string[]; early?: boolean };

// ---- what comes back

const FACT_OF: Partial<Record<OutcomeKind, string[]>> = {
  reply: ["replied"], payment: ["paid"], donation: ["paid", "donated"], booking: ["booked"], call: ["called"], signup: ["signed up"],
  visit: ["visited", "clicked"], subscriber: ["subscribed"], install: ["installed"], cancel: ["cancelled"], listing: ["listed"],
};
// Only what came back can say these. An agent that hands work back, or files an event, can't.
// A rule finds "jobs_a_month" as "jobs a month", so these are matched just as loosely.
const factKey = (k: string): string => k.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const OWN = new Set(["sort", "from", "says", "said", "who", "url", "amount", "tries", ...Object.values(FACT_OF).flat()].map(factKey));
const MONEY = new Set(["paid", "donated"]);
const without = (f: Facts | undefined, keys: Set<string>): Facts => Object.fromEntries(Object.entries(f ?? {}).filter(([k]) => !keys.has(factKey(k))));
const agentFacts = (f: Facts | undefined): Facts => without(f, OWN);

const startFacts = (s: Sig): Facts => {
  // What a list says of somebody is never proof that they answered or paid.
  if (s.sort === LISTED) return { ...agentFacts(s.facts), sort: s.sort, from: s.from, ...(s.who ? { who: s.who } : {}), ...(s.url ? { url: s.url } : {}) };
  // An event's own facts can say what it likes, except that money came: that takes a receipt.
  const facts = isResult(s.sort) ? { ...s.facts } : without(s.facts, MONEY);
  if (isResult(s.sort)) for (const f of FACT_OF[s.sort] ?? []) facts[f] = true;
  return facts;
};
const cameFor = (item: Item, sigs: Sig[]): Sig[] => {
  const tied = new Set((item.walker as Tied).tied);
  // Oldest first, so their latest words are the ones left standing.
  return sigs.filter((s) => s.ref === refOfItem(item.id) && s.id !== item.signal && !tied.has(s.id)).reverse();
};
const fold = (w: Tied, came: Sig[], box: Box | undefined): Tied => {
  const facts: Facts = { ...w.facts };
  let heard = w.heard;
  let early = w.early ?? false;
  let paidBack = w.paidBack ?? false;
  for (const s of came) {
    if (isResult(s.sort)) {
      const set = FACT_OF[s.sort];
      if (!set) continue;
      for (const f of set) facts[f] = true;
      paidBack ||= set.includes("paid");
      if (typeof s.facts.amount === "number") facts.amount = (typeof facts.amount === "number" ? facts.amount : 0) + s.facts.amount;
      // A visit isn't an answer: it doesn't cut short a wait to hear back.
      heard ||= s.sort !== "visit" || box?.kind !== "wait";
      early ||= s.sort !== "visit" && box?.kind !== "wait";
    } else {
      Object.assign(facts, agentFacts(s.facts));
      if (s.words) facts.said = s.words;
      heard = true;
      early ||= box?.kind !== "wait";
    }
  }
  return { ...w, facts, heard, early, ...(paidBack ? { paidBack } : {}), tied: [...(w.tied ?? []), ...came.map((s) => s.id)] };
};

// ---- small things

export const roll = (item: number | string, box: string): number => createHash("sha256").update(`${item}:${box}`).digest().readUInt32BE(0) % 100;
// The next 8 in the morning, here.
export const morning = (after: number): number => {
  const d = new Date(after);
  d.setHours(8, 0, 0, 0);
  if (d.getTime() <= after) d.setDate(d.getDate() + 1);
  return d.getTime();
};
const drawing = (text: string): Flow | null => {
  try {
    return readFlow(text);
  } catch {
    // Drawn before the rules changed: it can't be turned on like this either, so nothing moves.
    return null;
  }
};
const named = (f: Flow, id: string): string => `“${boxAt(f, id)?.title ?? id}”`;
const wentBy = (f: Flow, l: Link): string => {
  if (l.rule === null) return `On to ${named(f, l.b)}.`;
  return ruleOf(l.rule, boxAt(f, l.a)?.title).is === "else" ? `Nothing else fit, so on to ${named(f, l.b)}.` : `It fit “${l.rule}”, so on to ${named(f, l.b)}.`;
};
const ENDED = { "out of days": "Its last day has passed", "out of money": "Its money is spent" } as const;

// ---- moving one

interface Pass {
  gtm: Gtm;
  runner: AgentRunner | null;
  product: string;
  now: number;
  today: string;
  out: FlowTick[];
}
// The flow as it is this instant, when it's still running under the turn-on the item has.
const running = async (p: Pass, item: Pick<Item, "flow" | "turn">): Promise<{ f: FlowRead; drawn: Flow } | null> => {
  const f = (await readFlows(p.gtm, p.product, p.today)).find((x) => x.id === item.flow);
  const drawn = f?.on?.turn === item.turn ? drawing(f.on.text) : null;
  return f && drawn ? { f, drawn } : null;
};
type Change = Pick<Item, "state" | "why" | "walker" | "due">;
const move = (p: Pass, item: Item, to: Change, by = "Tract"): Promise<Item | null> =>
  p.gtm.flows.save(item, to, to.walker.at !== item.walker.at || to.state === "done" || to.state === "stopped" || to.state === "person" || to.state === "post" || to.state === "agent" ? { to: to.walker.at, why: to.why, by } : undefined);

// One step, in one transaction. The item as it is after, or null when there's nothing more to do now.
const step = (p: Pass, id: number, came: Sig[]): Promise<Item | null> =>
  p.gtm.store.tx(async () => {
    const item = await p.gtm.flows.item(id);
    if (!item || (item.state !== "going" && item.state !== "waiting" && item.state !== "theirs")) return null;
    const on = await running(p, item);
    if (!on) return null;
    const { f, drawn } = on;
    const untied = cameFor(item, came);
    const walker: Tied = untied.length ? fold(item.walker, untied, boxAt(drawn, item.walker.at)) : item.walker;
    let n: Next = next(drawn, walker, p.now, morning);
    // Nobody can be moved on, only seen to have gone: once they're heard from, they took the likeliest way.
    if (n.do === "theirs" && walker.heard) {
      const [link] = [...n.links].sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));
      if (link) n = { do: "go", link };
    }
    // Saved only when something is different, so a pass with nothing to do writes nothing.
    const rest = async (state: ItemState, why: string, due: string | null = null): Promise<Item | null> => {
      if (state !== item.state || why !== item.why || due !== item.due || untied.length) await move(p, item, { state, why, walker, due });
      return null;
    };
    switch (n.do) {
      case "go": {
        // Getting to a signal box that's led to says it happened, unless it has been passed on too often.
        const at = boxAt(drawn, n.link.b);
        const says = at && announces(drawn, at) ? at : null;
        const spent = says && (walker.up?.hops ?? 0) >= MOST_HOPS;
        const why = wentBy(drawn, n.link) + (spent ? ` Not said again: it has been passed on ${MOST_HOPS} times.` : "");
        const there: Tied = walk(walker, n.link.b, p.now, roll(item.id, n.link.b));
        there.took = [...new Set([...(walker.took ?? []), `${n.link.a}>${n.link.b}`])];
        // An answer that beat the yes, or the second message: the wait for it is already over.
        if (there.early && boxAt(drawn, n.link.b)?.kind === "wait") Object.assign(there, { heard: true, early: false });
        const to = await move(p, item, { state: "going", why, walker: there, due: null });
        // In the step's own transaction: killed here, neither happened.
        if (to && says?.sort) {
          const { said, who, url } = walker.facts;
          await announce(p.gtm, to, says.sort, says.title, { ...without(walker.facts, OWN), ...(said === undefined ? {} : { said }), ...(who === undefined ? {} : { who }), ...(url === undefined ? {} : { url }) }, p.today);
        }
        if (to) p.out.push({ product: p.product, flow: f.id, did: "moved", says: `${item.name}: ${why}` });
        return to;
      }
      case "wait":
        return rest("waiting", `Waiting at ${named(drawn, walker.at)}.`, new Date(n.until).toISOString());
      case "theirs":
        return rest("theirs", "Up to them now.");
      case "yes": {
        await move(p, item, { state: "person", why: `${named(drawn, n.box.id)} stops for your yes.`, walker, due: null });
        return null;
      }
      case "wake":
      case "judge": {
        // Held, not stopped: turned on again with more days or money, it goes on from here.
        if (f.ended) return rest("going", `${ENDED[f.ended]}, so nothing new starts.`);
        const saved = await move(p, item, { state: "agent", why: `It's an agent's turn at ${named(drawn, n.box.id)}.`, walker, due: null });
        if (saved) await p.gtm.flows.wake({ item: item.id, step: saved.step, space: p.product, flow: f.id, turn: item.turn, box: n.box.id, ask: n.do === "judge" ? { judge: n.says } : { job: n.box.job ?? "Do this step" } });
        return null;
      }
      case "end": {
        const why = { arrived: "It arrived.", "no rule fits": `None of the ways out of ${named(drawn, walker.at)} fit.`, "going in circles": "It was going round in circles.", "box is gone": "Its box is gone from the drawing." }[n.why];
        const to = await move(p, item, { state: n.why === "arrived" ? "done" : "stopped", why, walker, due: null });
        if (to && n.why !== "arrived") p.out.push({ product: p.product, flow: f.id, did: "stopped", says: `${item.name}: ${why}` });
        return null;
      }
    }
  });

// What an agent handed back: on to a person, or on its way.
const takeIn = async (p: Pass, id: number): Promise<void> => {
  await p.gtm.store.tx(async () => {
    const item = await p.gtm.flows.item(id);
    if (item?.state !== "agent") return;
    const on = await running(p, item);
    if (!on) return;
    const w = (await p.gtm.flows.wakes(p.product, { items: [id] })).at(-1);
    // Called off under it: it asks for the work again.
    if (!w || w.state === "off") {
      await move(p, item, { state: "going", why: item.why, walker: item.walker, due: null });
      return;
    }
    if (w.state !== "back" || !w.back) return;
    const box = boxAt(on.drawn, item.walker.at);
    const walker: Walker = { ...item.walker, facts: { ...item.walker.facts, ...agentFacts(w.back.facts) } };
    const by = w.by || "An agent";
    if (w.back.failed) {
      const why = `${by} couldn't do it: ${w.back.says}`;
      if (await move(p, item, { state: "stopped", why, walker, due: null }, by)) p.out.push({ product: p.product, flow: item.flow, did: "stopped", says: `${item.name}: ${why}` });
    } else if ("judge" in w.ask) await move(p, item, { state: "going", why: w.back.says, walker: { ...walker, judged: w.back.fits ?? [] }, due: null }, by);
    else if (box?.asks === false) {
      if (await move(p, item, { state: "going", why: w.back.says, walker: { ...walker, ready: true }, due: null }, by)) await grow(p, on.drawn, w);
    }
    else await move(p, item, { state: "person", why: w.back.says, walker, due: null }, by);
  });
};

// Who was found goes on the list the box looks after, and through the flow from there like anybody else.
const grow = async (p: Pass, drawn: Flow, w: Wake | undefined): Promise<void> => {
  const list = w?.back?.rows?.length ? listAt(drawn, w.box) : null;
  if (list !== null && w?.back?.rows) await p.gtm.brought.add(p.product, list, w.back.rows, p.today);
};

// Tract's standing ask over the step it's at.
const askFor = (asks: Kept[], item: Item): Kept | undefined => asks.find((k) => k.key === TRACTS && k.s.is === "want" && k.s.input?.item === item.id && k.s.input.step === item.step);

// Where one waiting on a person stands: asked if it hasn't been, and moved once it's answered.
const answered = async (p: Pass, item: Item): Promise<void> => {
  const said = p.gtm.statements;
  const ask = askFor(await said.wants(p.product, ["go-on"], [item.id]), item)?.seq ?? null;
  const a = ask === null ? undefined : (await said.settledBy([ask])).get(ask);
  if (ask === null || a?.state === "failed") {
    if ((await askGoOn(p.gtm, item, p.today)) !== null) p.out.push({ product: p.product, flow: item.flow, did: "asked", says: `${item.name} waits for your yes.` });
    return;
  }
  if (!a) return;
  if (!a.yes) {
    if (await stopItem(p.gtm, p.runner, item, "You said no.", a.by)) p.out.push({ product: p.product, flow: item.flow, did: "stopped", says: `${item.name}: you said no.` });
    return;
  }
  if (a.state === "started" && Date.now() - atMs(a.at) < YES_SETTLES_MS) return;
  const over = askFor(await said.wants(p.product, ["go-on"], [item.id]), item)?.s;
  await p.gtm.store.tx(async () => {
    const now = await p.gtm.flows.item(item.id);
    const on = await running(p, now ?? item);
    if (now?.state !== "person" || now.step !== item.step || !on) return;
    // A yes on words isn't them going out: they stay at this box until a person says they posted them.
    const post = await postAfter(p.gtm, now, over?.is === "want" ? over.input : undefined);
    if (post) await move(p, now, { state: "post", why: "Yours to post.", walker: { ...now.walker, post }, due: null }, a.by);
    else if (await move(p, now, { state: "going", why: "You said yes.", walker: { ...now.walker, ready: true }, due: null }, a.by)) await grow(p, on.drawn, (await p.gtm.flows.wakes(p.product, { items: [now.id], state: ["back"] })).filter((w) => w.box === now.walker.at).at(-1));
  });
};

// Everything on the way: what's running under a flow that's off stops, and under a redrawn one carries over.
const carryOver = async (p: Pass, flows: FlowRead[]): Promise<void> => {
  let latest = flows;
  for (const item of await p.gtm.flows.items(p.product, { live: true })) {
    let f = latest.find((x) => x.id === item.flow);
    if (f?.on?.turn === item.turn) continue;
    // Read again before acting: it may have been turned on since the pass began.
    latest = await readFlows(p.gtm, p.product, p.today);
    f = latest.find((x) => x.id === item.flow);
    if (!f?.on) {
      await stopItem(p.gtm, p.runner, item, f?.away ? "It was put away" : "It was turned off", "Tract");
      continue;
    }
    if (f.on.turn === item.turn) continue;
    const drawn = drawing(f.on.text);
    if (!drawn) continue;
    const box = boxAt(drawn, item.walker.at);
    if (!box) {
      await stopItem(p.gtm, p.runner, item, "Its box is gone from the drawing that's running now.", "Tract");
      continue;
    }
    const before = (await p.gtm.statements.one(p.product, item.turn))?.s;
    const old = before?.is === "want" && typeof before.input?.text === "string" ? drawing(before.input.text) : null;
    const was = old ? boxAt(old, item.walker.at) : undefined;
    // What an agent or a person has in hand stays theirs, unless the box now asks for something else.
    const rules = (f: Flow) => outs(f, box.id).map((l) => l.rule).join("\n");
    const same = was !== undefined && old !== null && was.kind === box.kind && was.job === box.job && was.asks === box.asks && rules(old) === rules(drawn);
    // Words already said yes to stay theirs to post, however the box has been redrawn.
    const keep = item.state === "post" || (same && (item.state === "agent" || item.state === "person"));
    // The same box keeps what was done for it, so work already seen isn't asked for twice.
    const walker: Walker = same || keep ? item.walker : { ...item.walker, ready: false, judged: null };
    const saved = await p.gtm.flows.save(item, { state: keep ? item.state : "going", why: keep ? item.why : "It goes on in the new drawing.", walker, due: null, turn: f.on.turn }, { to: walker.at, why: "Turned on again, so it goes on in the new drawing.", by: f.on.by });
    if (!saved) continue;
    // Work still in hand now spends the new turn-on's money, not the old one's.
    if (keep) await p.gtm.flows.carry(item.id, f.on.turn);
    // What was asked of a person was over the step before this one.
    for (const k of await p.gtm.statements.wants(p.product, ["go-on"], [item.id]))
      if (k.key === TRACTS && !(await p.gtm.statements.unsaid(saidAt(p.product, k.seq))) && !(await p.gtm.statements.settledBy([k.seq])).has(k.seq))
        await p.gtm.statements.keep(TRACT, { id: newId(), space: p.product, is: "unsay", of: saidAt(p.product, k.seq) }, p.today);
    if (!keep)
      for (const w of await p.gtm.flows.wakes(p.product, { items: [item.id], state: ["open", "taken"] })) await callOff(p, w);
  }
};
const callOff = async (p: Pass, w: Wake): Promise<void> => {
  await p.gtm.flows.callOff(w.id, w.held);
  if (w.request === null) return;
  if (p.runner) {
    p.runner.stop(w.request);
    await p.gtm.flows.stopped(w.id);
  }
  await p.gtm.requests.cancel(w.request).catch(() => undefined);
};

// ---- what happened

// The clock, for flows that go by it: a day begins at 6 in the morning here and a week on Monday. The one
// that's going counts for a flow turned on in the middle of it, so watching something starts with a look.
const DAWN = 6 * HOUR;
export const ticks = (product: string, now: number, starts: Set<string>): Sig[] => {
  const day = localDay(now - DAWN);
  const monday = addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
  return [...starts].filter(isClock).map((sort) => {
    const on = sort === "week" ? monday : day;
    const id = `tick-${sort}-${on}`;
    return { id, at: addressOf(product, "signal", id), sort, name: `${sort === "week" ? "Week of" : "The morning of"} ${shortDay(on)}`, says: "", words: "", day: on, recordedAt: `${on} 06:00:00`, url: null, who: null, ref: null, about: null, facts: { sort }, from: "Tract", by: TRACT.who, proven: "confirmed", person: false };
  });
};

const COST: Record<Cost, number> = { money: 0, words: 1, click: 2, number: 3 };
// New signals for every flow that's on, inside its day's limit. A signal goes through a flow once.
const intake = async (p: Pass, flows: FlowRead[], sigs: Sig[]): Promise<void> => {
  for (const f of flows) {
    const drawn = f.on && !f.ended ? drawing(f.on.text) : null;
    if (!f.on || !drawn || f.today >= f.on.a_day) continue;
    const { turn, a_day } = f.on;
    const since = atMs(f.on.at);
    const had = await p.gtm.flows.had(p.product, f.id);
    const starts = startsFrom(drawn);
    const due = sigs
      .flatMap((s) => {
        const box = starts.find((b) => b.sort?.toLowerCase() === s.sort && b.holds === s.list);
        // What this flow's own link brought back is about the one that's already in it.
        const ours = s.ref === null ? null : itemOfRef(s.ref);
        // Too old to matter isn't acted on, however late it's read.
        return box && !had.has(s.id) && (isClock(s.sort) || s.list !== undefined || atMs(s.recordedAt) >= since) && daysFrom(s.day, p.today) <= sortOf(s.sort).fresh ? [{ s, box, ours }] : [];
      })
      // What cost the sender most goes first, then whatever has waited longest.
      .sort((a, b) => COST[sortOf(a.s.sort).cost] - COST[sortOf(b.s.sort).cost] || a.s.recordedAt.localeCompare(b.s.recordedAt));
    for (const { s, box, ours } of due) {
      if (ours !== null) {
        const from = await p.gtm.flows.item(ours);
        if (from?.space === p.product && from.flow === f.id) continue;
      }
      const took = await p.gtm.store.tx(async () => {
        if (!(await running(p, { flow: f.id, turn }))) return "off";
        if ((await p.gtm.flows.startedToday(p.product, f.id)) >= a_day) return "full";
        return (await p.gtm.flows.start({ space: p.product, flow: f.id, signal: s.id, sort: s.sort, name: s.name, turn, walker: { ...setOff(box.id, startFacts(s), p.now, roll(s.id, box.id)), ...(s.up ? { up: s.up } : {}) } })) ? "took" : "had";
      });
      if (took === "off" || took === "full") break;
      if (took === "took") p.out.push({ product: p.product, flow: f.id, did: "took", says: s.name });
    }
  }
};

// ---- Tract's own agent

const ofWake = (w: Wake): string => wakeHead(addressOf(w.space, "wake", String(w.id)));
const finished = (r: AgentRequest | null): boolean => r === null || r.status === "done" || r.status === "failed";

// What Tract's runs came to: priced once they're over, let go when they ended with nothing, and started
// again when Tract stopped under them.
const reconcile = async (p: Pass): Promise<void> => {
  // Turned off from a process that runs no agents (an agent's own MCP, the CLI): the one here is stopped now.
  if (p.runner)
    for (const w of await p.gtm.flows.wakes(p.product, { state: ["off"] })) {
      if (w.request === null) continue;
      p.runner.stop(w.request);
      await p.gtm.flows.stopped(w.id);
    }
  for (const w of await p.gtm.flows.wakes(p.product, { state: ["taken", "back"] })) {
    if (w.request === null) continue;
    const r = await p.gtm.requests.get(w.request).catch(() => null);
    if (w.state === "back") {
      if (finished(r)) await p.gtm.flows.settle(w.id, r?.costUsd ?? null);
    } else if (w.key !== TRACTS) continue;
    else if (!r || finished(r)) await p.gtm.flows.letGo(w.id, r?.costUsd ?? w.held);
    else if (r.status === "open" && r.agent) {
      // A restart took the agent away mid-run. What it spent isn't known, and it isn't the agent's miss.
      await p.gtm.flows.letGo(w.id, w.held);
      await p.gtm.requests.cancel(r.id);
    } else if (r.status === "open") {
      // Filed and taken, and Tract stopped before the agent began. Past the last day, it never begins.
      const on = await running(p, w);
      // Filed to read the web, and it has since learned of somebody: it's filed again without.
      const item = wakeOf(r.instruction)?.open ? await p.gtm.flows.item(w.item) : null;
      if (!on || on.f.ended || (item && !opensUp(item, (await signalsOf(p.gtm, p.product)).get(item.signal)))) {
        await p.gtm.flows.letGo(w.id, 0);
        await p.gtm.requests.cancel(r.id);
      } else if (p.runner && doing(p.runner, "board")) await runOn(p, w.id, r, w.held, await p.gtm.budget.take(p.product, "board", w.held, p.now));
    } else if (p.runner && Date.parse(w.until ?? "") < p.now) {
      p.runner.stop(r.id);
      await p.gtm.requests.fail(r.id, "It had this for an hour and didn't hand it back.");
      await p.gtm.flows.letGo(w.id, w.held);
    }
  }
};
const runOn = async (p: Pass, wake: number, r: AgentRequest, cap: number, grant: Grant): Promise<void> => {
  // The day's money across every product comes first. It stays taken, and is tried again.
  if (!p.runner || grant.cap < SMALLEST_RUN_USD) {
    await grant.done(null);
    return;
  }
  try {
    await p.runner.run(r, await p.gtm.truth.repoOf(p.product), { cap: Math.min(cap, grant.cap), done: (cost) => grant.done(cost) });
  } catch (e) {
    // It never began (the repo is gone, the agent won't start): nothing is spent, and the day's money is
    // given back. Left as it was, each pass would hold more and every flow here would stop at this one.
    await grant.done(null);
    if ((await p.gtm.requests.get(r.id)).status !== "open") return;
    await p.gtm.requests.fail(r.id, (e as Error).message);
    await p.gtm.flows.letGo(wake, 0);
    return;
  }
  p.out.push({ product: p.product, flow: "", did: "agent", says: r.asked });
};

// Two runs that came back empty-handed are enough.
const giveUp = async (p: Pass): Promise<void> => {
  const open = await p.gtm.flows.wakes(p.product, { state: ["open"] });
  if (!open.length) return;
  const asked = await p.gtm.requests.list(p.product);
  for (const w of open) {
    if (asked.filter((r) => r.instruction.startsWith(ofWake(w)) && finished(r)).length < TRIES) continue;
    const item = await p.gtm.flows.item(w.item);
    const why = "Tract's agent tried twice and didn't hand it back.";
    if (item?.state === "agent" && (await stopItem(p.gtm, p.runner, item, why, "Tract"))) p.out.push({ product: p.product, flow: item.flow, did: "stopped", says: `${item.name}: ${why}` });
  }
};

const busy = async (p: Pass): Promise<boolean> => {
  for (const w of await p.gtm.flows.wakes(p.product, { state: ["open", "taken", "back"] }))
    if (w.request !== null && !finished(await p.gtm.requests.get(w.request).catch(() => null))) return true;
  return false;
};
// One agent at a time for a product, on the oldest work nobody has.
const startOne = async (p: Pass): Promise<void> => {
  if (!p.runner || !doing(p.runner, "board")) return;
  if (await busy(p)) return;
  const free = (await p.gtm.flows.wakes(p.product, { state: ["open", "taken"] })).filter((w) => w.state === "open" || Date.parse(w.until ?? "") < p.now);
  if (!free.length) return;
  const flows = await readFlows(p.gtm, p.product, p.today);
  for (const w of free) {
    const f = flows.find((x) => x.id === w.flow);
    const drawn = f?.on && !f.ended ? drawing(f.on.text) : null;
    const box = drawn ? boxAt(drawn, w.box) : undefined;
    // "When I say" is taken by whoever the person tells to, never by itself.
    if (!f?.on || !box || box.when === "when I say") continue;
    // Counted in ten-thousandths, so money exactly at the limit isn't lost to a rounding.
    const left = Math.round((f.on.spend - f.spent - f.held) * 10_000) / 10_000;
    if (left < SMALLEST_RUN_USD) continue;
    const item = await p.gtm.flows.item(w.item);
    const on = item?.state === "agent" ? await running(p, item) : null;
    if (!item || !on) continue;
    const grant = await p.gtm.budget.take(p.product, "board", Math.min(BUDGETS_USD.board, left), p.now);
    if (grant.cap < SMALLEST_RUN_USD) {
      await grant.done(null);
      await noteJob(p.gtm, p.product, `flow:${on.f.id}`, `Today's budget for agent work is spent, so “${on.f.name}” waits until tomorrow.`, p.now);
      return;
    }
    const open = opensUp(item, (await signalsOf(p.gtm, p.product)).get(item.signal));
    // What it said the last time this box ran, so "what changed since" has something to go by.
    const past = isClock(item.sort) ? (await p.gtm.flows.wakes(p.product, { flow: w.flow, state: ["back"] })).filter((x) => x.box === w.box && x.id < w.id && x.back && !x.back.failed).at(-1)?.back?.says : undefined;
    const held = drawn && listAt(drawn, w.box);
    const list = held ? await p.gtm.brought.read(p.product, held) : null;
    const instruction = wakeAsk({ ...(past ? { past } : {}), open, sent: (item.walker.posted ?? []).map((x) => x.words), space: p.product, wake: addressOf(p.product, "wake", String(w.id)), flow: on.f.name, who: box.title, work: w.ask, signal: item.name, words: typeof item.walker.facts.said === "string" ? item.walker.facts.said : "", row: typeof item.walker.facts.row === "string" ? item.walker.facts.row : "", ...(box.says && drawn ? { says: filled(drawn, box.says) } : {}), ...(list ? { list: { name: list.name, columns: list.fields.map((x) => x.label) } } : {}) });
    const job = "job" in w.ask ? w.ask.job : "say which way it goes";
    // Filed and taken together, with the money counted as it's taken: all of it or none.
    const taken = await p.gtm.store
      .tx(async () => {
        // Looked at again here: another Tract may have started one since.
        const now = (await busy(p)) ? null : await running(p, item);
        const cap = now?.f.on && !now.f.ended ? Math.min(grant.cap, now.f.on.spend - now.f.spent - now.f.held) : 0;
        if (cap < SMALLEST_RUN_USD) return null;
        const r = await p.gtm.requests.file(p.product, [], instruction, `${box.title}: ${job}`.slice(0, 200));
        // Somebody took it in the meantime: the request filed for it goes too.
        if (!(await p.gtm.flows.take(w.id, { key: TRACTS, by: "Tract", ms: HOUR, request: r.id, held: cap }))) throw new Taken();
        return { r, cap };
      })
      .catch((e: unknown) => {
        if (e instanceof Taken) return null;
        throw e;
      });
    if (!taken) {
      await grant.done(null);
      continue;
    }
    await runOn(p, w.id, taken.r, taken.cap, grant);
    return;
  }
};
class Taken extends Error {}

// ---- the pass

// The live ones with something to do, oldest first. Worked out from a few reads of all of them, so a pass
// with nothing to do costs the same however many are waiting.
const dueNow = async (p: Pass, flows: FlowRead[], sigs: Sig[]): Promise<number[]> => {
  const live = (await p.gtm.flows.items(p.product, { live: true })).reverse();
  const at = (state: ItemState) => live.filter((i) => i.state === state).map((i) => i.id);
  const [people, agents] = [at("person"), at("agent")];
  const asks = people.length ? await p.gtm.statements.wants(p.product, ["go-on"], people) : [];
  const settled = await p.gtm.statements.settledBy(asks.map((k) => k.seq));
  // Oldest first, so the latest wake is the one left for each.
  const wakes = new Map((agents.length ? await p.gtm.flows.wakes(p.product, { items: agents }) : []).map((w) => [w.item, w]));
  const byRef = new Map<string, Sig[]>();
  for (const s of sigs) if (s.ref !== null) byRef.set(s.ref, [...(byRef.get(s.ref) ?? []), s]);
  const came = (i: Item) => cameFor(i, byRef.get(refOfItem(i.id)) ?? []).length > 0;
  return live.filter((i) => {
    // Nothing moves it but the person.
    if (i.state === "post") return false;
    if (i.state === "agent") return ((w) => !w || w.state === "off" || w.state === "back")(wakes.get(i.id));
    if (i.state === "person") return ((k) => !k || settled.has(k.seq))(askFor(asks, i));
    if (i.state === "theirs") return came(i);
    if (i.state === "waiting") return i.due === null || Date.parse(i.due) <= p.now || came(i);
    // Held because its flow has ended: it says so already.
    const ended = flows.find((f) => f.id === i.flow)?.ended;
    return !ended || !i.why.startsWith(ENDED[ended]) || came(i);
  }).map((i) => i.id);
};

const moveOn = async (p: Pass, id: number, sigs: Sig[]): Promise<void> => {
  const item = await p.gtm.flows.item(id);
  if (!item || !LIVE.includes(item.state)) return;
  const on = async () => {
    for (let n = 0; n < MOST_STEPS && (await step(p, id, sigs)); n++);
  };
  if (item.state === "agent") await takeIn(p, id);
  else if (item.state !== "person") await on();
  // Whatever it came to, one stopped for a yes is asked in this same pass.
  const after = await p.gtm.flows.item(id);
  if (after?.state === "agent" && item.state !== "agent") await takeIn(p, id);
  if (after?.state === "person") await answered(p, after);
  // A yes or a hand-back that sent it on is followed up at once.
  const moved = await p.gtm.flows.item(id);
  if (moved?.state === "going") await on();
  const last = await p.gtm.flows.item(id);
  if (last?.state === "person" && after?.state !== "person") await answered(p, last);
};

const passOne = async (p: Pass, flows: FlowRead[]): Promise<void> => {
  await carryOver(p, flows);
  await reconcile(p);
  const on = flows.filter((f) => f.on);
  if (on.length) {
    const live = await p.gtm.flows.items(p.product, { live: true });
    // Since the oldest turn-on or the oldest still on the way, whichever is earlier.
    const [since] = [...on.map((f) => f.on?.at ?? ""), ...live.map((i) => i.startedAt)].sort((a, b) => atMs(a) - atMs(b));
    const starts = new Set(on.flatMap((f) => ((d) => (d ? startsFrom(d).flatMap((b) => (b.sort ? [b.sort.toLowerCase()] : [])) : []))(drawing(f.on?.text ?? ""))));
    const sigs = [...ticks(p.product, p.now, starts), ...(await readSignals(p.gtm, p.product, { ...(since ? { since } : {}), today: p.today, starts })), ...(await readRows(p.gtm, p.product, on.map((f) => f.on?.text ?? ""), p.today))];
    await intake(p, on, sigs);
    for (const id of await dueNow(p, on, sigs)) await moveOn(p, id, sigs);
  }
  await giveUp(p);
  await startOne(p);
};

// Without a runner nothing is started, and the flows still move: agents elsewhere take the work.
export const flowsOnce = async (gtm: Gtm, _env: Env, runner: AgentRunner | null, now = Date.now()): Promise<FlowTick[]> => {
  const out: FlowTick[] = [];
  const owner = randomUUID();
  for (const { id: product } of await gtm.truth.list()) {
    try {
      const today = localDay(now);
      // Looked at before anything is taken: a product where no flow was ever on is left untouched.
      const flows = await readFlows(gtm, product, today);
      if (!flows.some((f) => f.last) || !(await gtm.flows.lease(product, owner, now, PASS_MS))) continue;
      try {
        // Read again now it's ours: whoever had it may have changed things.
        await passOne({ gtm, runner, product, now, today, out }, await readFlows(gtm, product, today));
      } finally {
        await gtm.flows.unlease(product, owner);
      }
    } catch (e) {
      // One product that can't be read doesn't hold up the rest; the next pass tries again.
      out.push({ product, flow: "", did: "failed", says: (e as Error).message });
    }
  }
  return out;
};

export const FLOW_TICK_MS = 60_000;
const SOON_MS = 2000;
// What a pass goes by. Its own leases are left out, or every pass would ask for another.
const WATCHED = /^(env_|flow_|signal_|record|agent_requests|code_changes|\*)/;
export const startFlows = (gtm: Gtm, env: Env, runner: AgentRunner | null, onTick?: (t: FlowTick[]) => void): (() => void) => {
  let busy = false;
  let again = false;
  let stopped = false;
  let last = 0;
  let soon: NodeJS.Timeout | null = null;
  const pass = () => {
    if (stopped) return;
    if (busy) return void (again = true);
    busy = true;
    last = Date.now();
    flowsOnce(gtm, env, runner)
      .then((t) => onTick?.(t))
      // The store was out of reach for this pass: the next one tries again.
      .catch(() => undefined)
      .finally(() => {
        busy = false;
        if (again) nudge();
        again = false;
      });
  };
  const nudge = () => {
    if (soon) return;
    soon = setTimeout(() => {
      soon = null;
      pass();
    }, Math.max(0, last + SOON_MS - Date.now()));
    soon.unref();
  };
  const unsubscribe = gtm.store.changes((table) => WATCHED.test(table) && nudge()).catch(() => null);
  const timer = setInterval(pass, FLOW_TICK_MS);
  timer.unref();
  pass();
  return () => {
    stopped = true;
    clearInterval(timer);
    if (soon) clearTimeout(soon);
    unsubscribe.then((u) => u?.()).catch(() => undefined);
  };
};
