// Loops that start loops, and what a set of them says from above (docs/specs/growth-map.md). One says
// something happened and another starts on it; what each comes to is counted on read from what came
// back by ref, so nobody can write it. The sums are src/core/growth.ts.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { aheadOf, between as apart, nextPrice, priceAhead, sameDrawing, type Better } from "../core/ahead.ts";
import { addDays, localDay, shortDay } from "../core/dates.ts";
import type { Facts, Flow } from "../core/flow.ts";
import { boxAt, flowWords, MOST_TEXT, readFlow, troubles } from "../core/flow.ts";
import { announces, between, FEW, feeds, leakOf, leakSays, quietSays, raceSays, sameTest, shapeOf, startingHere, startsFrom, takeWay, tallyOf, triedAndLost, worthOffering, type FixKind, type Gone, type Tally, type Won } from "../core/growth.ts";
import type { Change } from "../core/moves.ts";
import { MONEY_KINDS, moneyWords } from "../core/outcomes.ts";
import { sortOf } from "../core/signals.ts";
import { STARTERS } from "../core/starters.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { oneLine } from "../protocol/words.ts";
import type { Can, Link, Value } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { flowsIn, readFlows, turnOnSays, type FlowRead } from "./flows.ts";
import { cameBack, type Came } from "./came.ts";
import { workedFor } from "./carry.ts";
import { itemOfRef, LIVE, refOfItem, TRACTS, type Item } from "./flowstore.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows, saidAt, type Speaker } from "./said.ts";

// acts.ts, coveracts.ts and signals.ts all come back round to this file, so what's needed from them is
// asked for when something is looked at.
type CanDo = (act: string) => Can;
// An offer with its input filled in: `fixed` is all it can be, `typed` is only where it starts.
const filled = (can: Can, fixed: Record<string, string>, typed: Record<string, string | number> = {}): Can => {
  const s = can.input as { properties?: Record<string, Record<string, unknown>>; required?: string[] } | undefined;
  const properties = { ...(s?.properties ?? {}) };
  for (const [k, v] of Object.entries(fixed)) properties[k] = { ...properties[k], enum: [v], default: v };
  for (const [k, v] of Object.entries(typed)) properties[k] = { ...properties[k], default: v };
  return { ...can, input: { ...s, properties, required: [...new Set([...(s?.required ?? []), ...Object.keys(fixed)])] } };
};

// ---- one loop says it happened

// Nobody else can speak under this key, so what it files can be believed about who it came through.
export const ANNOUNCER: Speaker = { key: `${TRACTS}:loop`, who: { name: "Tract", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
// Passed on this many times, it stops, so two loops can't start each other for ever.
export const MOST_HOPS = 6;

// Files the event, in the transaction of the step that got there, once for each item and word.
export const announce = async (gtm: Gtm, item: Item, sort: string, says: string, facts: Facts, today: string): Promise<void> => {
  const up = item.walker.up ?? { hops: 0, refs: [], person: false };
  if (up.hops >= MOST_HOPS) return;
  const text = (v: unknown) => (typeof v === "string" && v && !/[^\s@]+@[^\s@]+\.[^\s@]+/.test(v) ? v : undefined);
  const [who, url, said] = [text(facts.who), text(facts.url), text(facts.said)];
  const rest = Object.fromEntries(Object.entries(facts).filter(([k]) => k !== "who" && k !== "url" && k !== "said"));
  const event = {
    sort,
    says: oneLine(says) || sortOf(sort).says,
    key: `${refOfItem(item.id)}:${sort}`,
    ...(who ? { who } : {}),
    ...(url ? { url } : {}),
    facts: {
      ...rest,
      ...(said ? { said } : {}),
      hops: up.hops + 1,
      refs: [...up.refs, refOfItem(item.id)].join(" "),
      // A chain that began with anything but a number that broke may be about somebody.
      person: up.person || !/^(break|tick)-/.test(item.signal) || ((item.walker as { tied?: string[] }).tied ?? []).some((id) => /^(event|find)-/.test(id)),
    },
  };
  try {
    await gtm.statements.keep(ANNOUNCER, { id: `loop-${item.id}-${sort}`, space: item.space, is: "saw", from: "Tract", event }, today);
  } catch (e) {
    // It went round and got here again: it has been said once already.
    if (!(e instanceof GtmError && e.code === "same_id")) throw e;
  }
};

// ---- what each loop has come to

export interface Loop1 {
  f: FlowRead;
  drawn: Flow | null;
  // The drawing its counts came from: what's running, or last ran. A later redraw earned none of them.
  ran: string;
  items: Item[];
  tally: Tally | null;
  gone: Gone[];
  cost: number | null;
  // Money that came back through its own links, and not through those of a loop further on.
  own: { id: number; item: number; day: string; value: number }[];
  // And words that came back the same way.
  heard: { item: number; day: string }[];
  // The loops it feeds, and how many it has started in each.
  starts: { id: string; name: string; n: number }[];
}
export interface Loops {
  by: Map<string, Loop1>;
  unit: string;
}

const OFF = ["It was turned off", "It was put away"];
const drawnOf = (text: string): Flow | null => {
  try {
    return readFlow(text);
  } catch {
    return null;
  }
};

export const loopsOf = async (gtm: Gtm, product: string, o: { today?: string; flows?: FlowRead[]; items?: Item[]; came?: Map<number, Came> } = {}): Promise<Loops> => {
  const today = o.today ?? localDay();
  const flows = o.flows ?? (await readFlows(gtm, product, today));
  const items = o.items ?? (flows.length ? await gtm.flows.items(product) : []);
  const [came, costs] = items.length ? await Promise.all([o.came ?? cameBack(gtm, product, items), gtm.flows.costByFlow(product)]) : [new Map<number, Came>(), new Map<string, number>()];
  // One currency for a sum over days, the one most of it came in: two added up would mean nothing.
  const seen = new Map<string, number>();
  for (const c of came.values()) for (const [cur, n] of Object.entries(c.money)) seen.set(cur, (seen.get(cur) ?? 0) + n);
  const currency = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
  const first = (days: string[]) => days.sort()[0] ?? null;

  const byFlow = new Map<string, Item[]>();
  for (const i of items) {
    const list = byFlow.get(i.flow);
    if (list) list.push(i);
    else byFlow.set(i.flow, [i]);
  }
  const flowOf = new Map(items.map((i) => [refOfItem(i.id), i.flow]));
  const own = new Map<string, Loop1["own"]>();
  const heard = new Map<string, Loop1["heard"]>();
  for (const o of items.length ? await gtm.outcomes.list(product) : []) {
    const item = itemOfRef(o.ref);
    const flow = item === null ? undefined : flowOf.get(refOfItem(item));
    if (item === null || flow === undefined) continue;
    if (o.kind === "reply") heard.set(flow, [...(heard.get(flow) ?? []), { item, day: o.observedAt.slice(0, 10) }]);
    if (o.currency !== currency || !MONEY_KINDS.includes(o.kind)) continue;
    own.set(flow, [...(own.get(flow) ?? []), { id: o.id, item, day: o.observedAt.slice(0, 10), value: o.value }]);
  }
  const drawn = new Map(flows.map((f) => [f.id, drawnOf(f.on?.text ?? f.last?.text ?? f.text)]));
  const links = feeds(flows.flatMap((f) => ((d) => (d && !f.away ? [{ at: f.id, space: product, flow: d }] : []))(drawn.get(f.id))));
  const started = new Map<string, number>();
  for (const i of items) {
    const before = i.walker.up?.refs.at(-1);
    const from = before === undefined ? undefined : flowOf.get(before);
    if (from !== undefined) started.set(`${from} ${i.flow}`, (started.get(`${from} ${i.flow}`) ?? 0) + 1);
  }
  const by = new Map<string, Loop1>();
  for (const f of flows) {
    const d = drawn.get(f.id) ?? null;
    const its = byFlow.get(f.id) ?? [];
    const gone = its.map((i): Gone => {
      const on = came.get(i.id)?.on ?? [];
      const replies = on.filter((x) => !x.paid);
      const word = !replies.length || replies.some((x) => !x.told) ? undefined : replies.some((x) => !x.loose) ? "told" : "loose";
      return { word, at: i.walker.at, live: LIVE.includes(i.state), left: i.state === "stopped" && OFF.includes(i.why), visits: i.walker.visits, took: i.walker.took ?? [], started: i.startedAt.slice(0, 10), moved: i.movedAt.slice(0, 10), paid: first(on.filter((x) => x.paid).map((x) => x.day)), replied: first(on.filter((x) => !x.paid).map((x) => x.day)), money: on.filter((x) => x.paid && x.currency === currency) };
    });
    const to = new Map<string, number>(links.filter((l) => l.from === f.id).map((l) => [l.to, 0]));
    for (const [key, n] of started) {
      const [from, into] = key.split(" ");
      if (from === f.id && into) to.set(into, n);
    }
    const cost = costs.get(f.id) ?? 0;
    by.set(f.id, { f, drawn: d, ran: f.on?.text ?? f.last?.text ?? f.text, items: its, gone, tally: d && (its.length || f.last) ? tallyOf(d, gone, today) : null, cost: cost > 0 ? Math.round(cost * 100) / 100 : null, own: own.get(f.id) ?? [], heard: heard.get(f.id) ?? [], starts: [...to].map(([id, n]) => ({ id, name: flows.find((x) => x.id === id)?.name ?? id, n })) });
  }
  return { by, unit: currency === "USD" ? "$" : currency };
};

// Once for one look, however many things in it ask, the other products' too.
export const loopsIn = (c: Ctx, product = c.product): Promise<Loops> => {
  let r = c.memo.get(`loops ${product}`) as Promise<Loops> | undefined;
  if (!r) c.memo.set(`loops ${product}`, (r = product === c.product ? flowsIn(c).then((a) => loopsOf(c.gtm, product, { flows: a.flows, items: a.items, came: a.came })) : loopsOf(c.gtm, product)));
  return r;
};

const NONE: Record<Won, string> = { paid: "none paid", "got there": "none got there", replied: "none replied" };
const others = async (c: Ctx) => (await c.gtm.truth.list()).filter((p) => p.id !== c.product && allows(c.from.reads, p.id));
// What was tried elsewhere and came to nothing, by the shape of the loop. Counts and a name only.
export const lostElsewhere = (c: Ctx): Promise<Map<string, string>> => {
  let r = c.memo.get(`lost ${c.product}`) as Promise<Map<string, string>> | undefined;
  if (!r)
    c.memo.set(`lost ${c.product}`, (r = (async () => {
      const lost = new Map<string, string>();
      for (const p of await others(c))
        for (const l of (await loopsIn(c, p.id).catch((): Loops => ({ by: new Map(), unit: "$" }))).by.values()) {
          const d = l.drawn;
          if (d && l.tally && !l.f.away && triedAndLost(l.tally)) lost.set(shapeOf(d), `Tried on ${p.name}: ${l.tally.in} in, ${NONE[l.tally.as]}.`);
        }
      return lost;
    })()));
  return r;
};

// What a flow says about itself, beside what flows.ts already shows.
export const growthOf = (product: string, l: Loop1, unit: string, warn: string | undefined, canDo: CanDo): { values: Value[]; links: Link[]; can: Can[]; more: string[] } => {
  const { drawn, tally: t } = l;
  const title = (id: string) => drawn?.boxes.find((b) => b.id === id)?.title ?? id;
  const n = (v: number | undefined): number | null => (t ? (v ?? 0) : null);
  const leak = t && drawn ? leakOf(drawn, t.counts) : null;
  const values: Value[] = [
    { id: "in", label: "People in", value: n(t?.in) },
    { id: "won", label: "Won", value: n(t?.won) },
    { id: "won-as", label: "Winning means", value: t?.as ?? null },
    { id: "cost", label: "Cost", value: l.cost, unit: "$" },
    { id: "per", label: "Cost for each one won", value: l.cost !== null && t?.won ? Math.round((l.cost / t.won) * 100) / 100 : null, unit: "$" },
    ...([7, 30] as const).flatMap((d): Value[] => [
      { id: `in:${d}`, label: `People in, ${d} days`, value: n(t?.days[d].in) },
      { id: `won:${d}`, label: `Won, ${d} days`, value: n(t?.days[d].won) },
      { id: `amount:${d}`, label: `Money, ${d} days`, value: t?.days[d].amount || null, unit },
    ]),
    { id: "leak", label: "Where most are lost", value: leak && "leak" in leak ? leak.leak.box : null },
    { id: "leak-says", label: "Where people stop", value: drawn ? leakSays(drawn, leak) : null },
    ...Object.entries(t?.counts ?? {}).flatMap(([box, c]): Value[] => [
      { id: `on:${box}`, label: `Went on from ${title(box)}`, value: c.on },
      { id: `ended:${box}`, label: `Ended at ${title(box)}`, value: c.ended },
    ]),
    ...Object.entries(t?.took ?? {}).map(([key, v]): Value => ((([a = "", b = ""]) => ({ id: `rate:${key}`, label: `From ${title(a)} to ${title(b)}`, value: v }))(key.split(">")))),
    ...(t && drawn ? t.races.map((r): Value => ({ id: `race:${r.box}`, label: title(r.box), value: raceSays(drawn, r.race) })) : []),
    ...l.starts.map((s): Value => ({ id: `started:${s.id}`, label: `Started in ${s.name}`, value: s.n })),
    { id: "warn", label: "Tried elsewhere", value: warn ?? null },
  ];
  return {
    values,
    links: l.starts.map((s) => ({ as: "starts", to: addressOf(product, "flow", s.id), name: s.name })),
    can: ((w) => (w ? [w] : []))(winnerCan(l, canDo)),
    more: warn ? [warn] : [],
  };
};
// Offered for the first test with a winner that's still in the drawing as it stands.
const winnerCan = (l: Loop1, canDo: CanDo): Can | null => {
  if (l.f.away) return null;
  for (const r of l.tally?.races ?? [])
    if (r.race.is === "won" && keeps(l, r.box, r.race.winner)) return filled(canDo("take-winner"), { box: r.box, winner: r.race.winner });
  return null;
};
const keeps = (l: Loop1, box: string, winner: string): boolean => {
  const latest = drawnOf(l.f.text);
  return latest !== null && l.drawn !== null && sameTest(l.drawn, latest, box) && takeWay(l.f.text, box, winner) !== null;
};

// ---- the same loop in another of their businesses

// The drawing is a person's own words about how to grow, never anybody's name, message or result.
export const UseHere = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/),
  name: z.string().trim().min(1).max(60),
  text: z.string().min(1).max(MOST_TEXT),
  from: z.string().min(1).max(600).describe("The flow it's from"),
});
export const TakeWinner = z.strictObject({ box: z.string().min(1).max(100).describe("The box that tries two ways"), winner: z.string().min(1).max(100).describe("The box the winning way leads to") });

// Every sort that has happened in a business or that its own loops say.
export const saidHere = (flows: FlowRead[], sorts: string[]): Set<string> =>
  new Set([...sorts, ...flows.flatMap((f) => ((d) => (d && !f.away ? d.boxes.filter((b) => announces(d, b)).flatMap((b) => b.sort ?? []) : []))(drawnOf(f.on?.text ?? f.text)))]);

const flowAt = async (d: Doing): Promise<Loop1> => {
  const p = partsOfAddress(d.on ?? "");
  const l = p.kind === "flow" ? (await loopsOf(d.gtm, d.space)).by.get(p.id) : undefined;
  if (!l) throw new GtmError(`Say which flow, in \`on\`: ${addressOf(d.space, "flow", "…")}.`, 404, "not_found");
  return l;
};
// Whether it may be copied from there, by someone who may read it.
const source = async (d: Doing, from: string): Promise<Loop1> => {
  const p = partsOfAddress(from);
  const known = p.kind === "flow" && p.space !== d.space && allows(d.reads, p.space) && (await d.gtm.truth.list()).some((x) => x.id === p.space);
  const l = known ? (await loopsOf(d.gtm, p.space)).by.get(p.id) : undefined;
  if (!l || l.f.away || !l.tally || !worthOffering(l.tally)) throw new GtmError("There's nothing that has worked there to copy.", 404, "not_found");
  return l;
};

export const GROWTH_ACTS: Record<string, Act> = {
  "take-winner": {
    label: "Keep the winner",
    input: TakeWinner,
    where: "a flow where one of two ways is winning",
    needs: "nothing",
    then: "The drawing loses the other way. What runs doesn't change until it's turned on again.",
    undo: "Draw it the way it was.",
    shows: () => "Keep the winning way",
    async check(i, d) {
      const x = TakeWinner.parse(i);
      const l = await flowAt(d);
      const won = l.tally?.races.some((r) => r.box === x.box && r.race.is === "won" && r.race.winner === x.winner);
      if (!won || !keeps(l, x.box, x.winner)) throw new GtmError("Neither way has won there.", 409, "invalid");
    },
    async run(i, d) {
      const x = TakeWinner.parse(i);
      const l = await flowAt(d);
      // Turning it on again stops whoever is at a box that's gone, so say how many before that yes.
      const kept = drawnOf(takeWay(l.f.text, x.box, x.winner) ?? "");
      const n = kept ? l.items.filter((it) => LIVE.includes(it.state) && !boxAt(kept, it.walker.at)).length : 0;
      return `It's redrawn with only the winner: turn “${l.f.name}” on again to run it.${n ? ` ${n} on the other way will stop then.` : ""}`;
    },
  },
  "use-here": {
    label: "Use it here",
    input: UseHere,
    where: "a loop that worked in another product",
    needs: "nothing",
    then: "It's drawn here. Nothing runs until you turn it on.",
    undo: "Put the flow away.",
    shows: (i) => ((x) => `${x.name}\n\n${x.text}`)(UseHere.parse(i)),
    async check(i, d) {
      const x = UseHere.parse(i);
      const l = await source(d, x.from);
      const flows = await readFlows(d.gtm, d.space);
      const { readSignals } = await import("./signals.ts");
      const known = saidHere(flows, (await readSignals(d.gtm, d.space)).map((s) => s.sort));
      if (startingHere(l.ran, known).text !== x.text) throw new GtmError("That drawing has changed there. Look again.", 409, "invalid");
      const had = flows.find((f) => f.id === x.id);
      if (had && !had.away) throw new GtmError(`There's already a flow called “${had.name}” here.`, 409, "invalid");
    },
    async run(i, d) {
      const { readSignals } = await import("./signals.ts");
      const { quiet } = startingHere(UseHere.parse(i).text, saidHere(await readFlows(d.gtm, d.space), (await readSignals(d.gtm, d.space)).map((s) => s.sort)));
      return `It's drawn here. Nothing runs until you turn it on.${quiet.length ? ` ${quietSays(quiet)}` : ""}`;
    },
  },
};

const PRICE = (s: string) => s || "no price said";
const startsSay = (f: Flow): string => startsFrom(f).map((b) => sortOf(b.sort ?? "").says.toLowerCase()).join(" or ");

const workedThings = async (c: Ctx): Promise<Draft[]> => {
  const [mine, here, all, { canDo }] = await Promise.all([c.gtm.truth.offer(c.product), flowsIn(c), others(c), import("./acts.ts")]);
  // Read only when there's something to offer.
  let known: Set<string> | null = null;
  const knownHere = async () => (known ??= saidHere(here.flows, [...(await (await import("./signals.ts")).signalsIn(c)).values()].map((s) => s.sort)));
  const shapes = new Set(here.flows.filter((f) => !f.away).flatMap((f) => ((d) => (d ? [shapeOf(d)] : []))(drawnOf(f.text))));
  const starters = new Map(STARTERS.map((s) => [shapeOf(readFlow(s.text)), s.id]));
  const out: { d: Draft; lost: number; rank: number }[] = [];
  for (const p of all) {
    // A product whose file has gone has nothing to offer.
    const theirs = await c.gtm.truth.offer(p.id).catch(() => null);
    if (!theirs) continue;
    for (const l of (await loopsIn(c, p.id)).by.values()) {
      const t = l.tally;
      const d = l.drawn;
      if (!t || !d || l.f.away) continue;
      const lost = triedAndLost(t);
      const shape = shapeOf(d);
      if (!lost && (!worthOffering(t) || shapes.has(shape))) continue;
      const as = lost ? null : startingHere(l.ran, await knownHere());
      // Under this business's own word for it, it may be here already.
      if (as && as.text !== l.ran && shapes.has(shapeOf(readFlow(as.text)))) continue;
      const days = l.gone.map((g) => g.started).sort();
      const [from, to] = [days[0] ?? "", days.at(-1) ?? ""];
      const starter = starters.get(shape);
      const id = ((base) => (here.flows.some((f) => f.id === base && !f.away) ? `${base}-${p.id}`.slice(0, 60).replace(/[^a-z0-9-]+/g, "-") : base))(l.f.id);
      const source = addressOf(p.id, "flow", l.f.id);
      const buyers = [theirs.audiences[0]?.who, mine.audiences[0]?.who];
      const says = lost ? `Tried on ${p.name}: ${t.in} in, ${NONE[t.as]}.` : `In ${p.name}, ${t.won} of ${t.in} ${t.as}. It may not work here.`;
      out.push({
        lost: lost ? 1 : 0,
        rank: between(t.won, t.in)[0],
        d: {
          at: addressOf(c.product, "worked", `${p.id}.${l.f.id}`), kind: "worked", name: l.f.name, says,
          state: lost ? { id: "lost", label: "Tried and lost", tone: "bad" } : { id: "worked", label: "Worked there", tone: "good" },
          more: [
            ...(as?.quiet.length ? [quietSays(as.quiet)] : []),
            ...(startsSay(d) ? [`Starts when ${startsSay(d)}.`] : []),
            ...(from ? [`${shortDay(from)} to ${shortDay(to)}.`] : []),
            ...(theirs.price !== mine.price ? [`Price there: ${PRICE(theirs.price)}. Here: ${PRICE(mine.price)}.`] : []),
            ...(buyers[0] && buyers[1] && buyers[0] !== buyers[1] ? [`Buyers there: ${oneLine(buyers[0])}. Here: ${oneLine(buyers[1])}.`] : []),
          ],
          values: [
            { id: "from", label: "Where", value: p.name },
            { id: "in", label: "People in", value: t.in },
            { id: "won", label: "Won", value: t.won },
            { id: "won-as", label: "Winning means", value: t.as },
            { id: "starter", label: "Ready-made it matches", value: starter ?? null },
            { id: "since", label: "From", value: from || null },
            { id: "until", label: "To", value: to || null },
            { id: "price", label: "Price there", value: theirs.price || null },
          ],
          can: lost ? [] : [filled(canDo("use-here"), { id, name: l.f.name, text: as?.text ?? l.ran, from: source })],
        },
      });
    }
  }
  return out.sort((a, b) => a.lost - b.lost || b.rank - a.rank).map((x) => x.d);
};
export const WORKED: Kind = { id: "worked", one: "From another business", many: "From your other businesses", says: "A loop that worked, or was tried and lost, and an approach that got an answer or a payment or was kept, in another of your products. Each says which.", asked: true, list: async (c) => [...(await workedThings(c)), ...(await workedFor(c, ""))] };

// ---- the one thing most worth fixing

export interface Fix {
  fix: FixKind;
  weight: number;
  name: string;
  says: string;
  // Where its can is asked. A yes is never a can: then it's the thing to answer.
  on: Link;
  can: Can | null;
  // A change already drawn, and what a yes to it says, in order.
  change?: Change;
  press?: { act: string; input: Record<string, unknown> }[];
}
// What a loop that sells has been paid, when enough were asked and most of them paid one price.
const pricedAt = (l: Loop1, t: Tally): { price: number; paid: number; of: number } | null => {
  const [first] = l.own;
  if (t.as !== "paid" || !first || l.own.some((m) => m.value !== first.value)) return null;
  const paid = new Set(l.own.map((m) => m.item));
  const of = l.items.filter((i, n) => paid.has(i.id) || !(l.gone[n]?.live || l.gone[n]?.left)).length;
  return of >= FEW && paid.size * 2 >= of ? { price: first.value, paid: paid.size, of } : null;
};
// A redraw as one yes: drawn, and running inside the limits the person already said yes to. Null when it
// couldn't be turned on, so nothing is offered that a yes wouldn't finish.
export const ready = (l: Loop1, x: { id: Better; was: string; text: string }): { change: Change; press: { act: string; input: Record<string, unknown> }[]; runs: boolean } | null => {
  const { f } = l;
  const d = drawnOf(x.text);
  if (!d || troubles(d).some((t) => t.stops)) return null;
  const left = f.on ? Math.round((f.on.spend - f.spent - f.held) * 100) / 100 : 0;
  const runs = f.on !== null && !f.ended && (f.on.spend === 0 || left > 0);
  const on = runs && f.on ? { text: x.text, a_day: f.on.a_day, spend: f.on.spend === 0 ? 0 : left, until: f.on.until } : null;
  const before = ((w) => (w ? flowWords(w) : []))(drawnOf(x.was));
  const { adds, drops } = apart(x.was, x.text);
  return {
    runs,
    change: { id: x.id, at: f.at, was: x.was, text: x.text, adds, drops, keeps: on ? `Same limits: ${on.a_day} a day, ${on.spend ? `$${on.spend} left` : "nothing spent"}, until ${shortDay(on.until)}.` : "Nothing runs until you turn it on.", news: flowWords(d).filter((w, i) => (x.id === "changed" ? !before.includes(w) : adds.includes(d.boxes[i]?.id ?? ""))), shows: on ? turnOnSays(on) : null },
    press: [...(x.text === f.text ? [] : [{ act: "draw", input: { text: x.text } }]), ...(on ? [{ act: "turn-on", input: on }] : [])],
  };
};
// Kept to the second, in UTC, with or without saying so.
const inSec = (at: string | null | undefined): number => Math.floor(Date.parse(at ? (/Z|[+-]\d\d:?\d\d$/.test(at) ? at : `${at.replace(" ", "T")}Z`) : "") / 1000) || 0;
const inFlow = (c: Ctx, id: string, name: string, as = "on"): Link => ({ as, to: addressOf(c.product, "flow", id), name });

export const fixes = async (c: Ctx): Promise<Fix[]> => {
  const [loops, { items }, { canDo }] = await Promise.all([loopsIn(c), flowsIn(c), import("./acts.ts")]);
  const out: Fix[] = [];
  const people = allows(c.from.people, c.product);
  const money = people ? items.filter((i) => (i.state === "person" || i.state === "post") && sortOf(i.sort).cost === "money") : [];
  if (money[0]) {
    const asks = await c.gtm.statements.wants(c.product, ["go-on"], money.map((i) => i.id));
    const settled = await c.gtm.statements.settledBy(asks.map((k) => k.seq));
    const ask = asks.find((k) => k.key === TRACTS && !settled.has(k.seq));
    const sum = money.reduce((n, i) => n + (typeof i.walker.facts.amount === "number" ? i.walker.facts.amount : 0), 0);
    // A yes to give, or else words already said yes to that are theirs to post.
    const yours = money.find((i) => i.state === "post");
    const to = ask ? saidAt(c.product, ask.seq) : yours ? addressOf(c.product, "step", String(yours.id)) : null;
    if (to) out.push({ fix: "money", weight: sum || money.length, name: money.length === 1 ? "Somebody who paid waits for you" : `${money.length} who paid wait for you`, says: sum ? `${moneyWords("USD", sum)} in. They're waiting.` : "They're waiting.", on: { as: "answer", to, name: money[0].name }, can: null });
  }
  for (const l of loops.by.values()) {
    const { f, drawn, tally: t } = l;
    if (!drawn || f.away) continue;
    if (f.on && !f.ended && !sameDrawing(f.on.text, f.text)) {
      const change = ready(l, { id: "changed", was: f.on.text, text: f.text });
      if (change?.runs && !f.passed.includes("changed")) out.push({ fix: "changed", weight: l.items.length, name: `“${f.name}” has a change that isn't running`, says: "The old one still is.", on: inFlow(c, f.id, f.name), can: null, ...change });
      continue;
    }
    const win = winnerCan(l, canDo);
    const race = t?.races.find((r) => r.race.is === "won");
    if (win && race?.race.is === "won") {
      const way = takeWay(f.text, race.box, race.race.winner);
      const made = way === null ? null : ready(l, { id: "winner", was: f.text, text: way });
      if (!f.passed.includes("winner")) out.push({ fix: "winner", weight: race.ways[0].n + race.ways[1].n, name: raceSays(drawn, race.race), says: `${((w, o) => `${w.won} of ${w.n} against ${o.won} of ${o.n}`)(...((r) => (r[0].to === race.race.winner ? r : ([r[1], r[0]] as const)))(race.ways))} in “${f.name}”. Keep it and drop the other.${((n) => (n ? ` ${n === 1 ? "1 reply is" : `${n} replies are`} only an agent's word.` : ""))(race.ways.reduce((n, w) => n + (w.told ?? 0), 0))}`, on: inFlow(c, f.id, f.name), can: win, ...(made ? { change: made.change, press: [{ act: "take-winner", input: { box: race.box, winner: race.race.winner } }, ...made.press.slice(1)] } : {}) });
      // One change at a time: the next is worked out from the drawing this one leaves.
      if (!f.passed.includes("winner")) continue;
    }
    // Only whoever went through the drawing that's running says anything about it: a change just made is
    // given its chance before the next one is offered.
    const fresh = t && f.since !== null ? tallyOf(drawn, l.gone.filter((_, i) => inSec(l.items[i]?.startedAt) > inSec(f.since)), localDay()) : t;
    // Most say yes to what it asks: that's worth finding out about before whoever said no.
    const asked = fresh && f.on && !f.ended && !f.passed.includes("price") ? pricedAt(l, fresh) : null;
    const dearer = asked && priceAhead(f.text, asked.price, nextPrice(asked.price), `${asked.paid} of ${asked.of} paid ${moneyWords("USD", asked.price)}, and nobody has been asked for more.`);
    const priced = dearer ? ready(l, dearer) : null;
    if (dearer && asked && priced) {
      out.push({ fix: "price", weight: asked.of, name: dearer.says, says: dearer.why, on: inFlow(c, f.id, f.name), can: null, ...priced });
      continue;
    }
    const leak = fresh && !f.ended ? leakOf(drawn, fresh.counts) : null;
    if (leak && "leak" in leak) {
      const idea = aheadOf(f.text, leak.leak, f.passed);
      const made = idea ? ready(l, idea) : null;
      if (idea && made) out.push({ fix: "leak", weight: leak.leak.lost, name: idea.says, says: idea.why, on: inFlow(c, f.id, f.name), can: null, ...made });
      else if (!f.passed.length) out.push({ fix: "leak", weight: leak.leak.lost, name: leakSays(drawn, leak) ?? "", says: `In “${f.name}”.`, on: inFlow(c, f.id, f.name), can: { ...filled(canDo("describe"), {}, { words: `Fix where people stop at “${boxAt(drawn, leak.leak.box)?.title ?? leak.leak.box}”: ${leakSays(drawn, leak) ?? ""}` }), label: "Fix it" } });
    }
    if (f.on && f.ended) {
      const live = l.items.filter((i) => LIVE.includes(i.state)).length;
      // The same limits again, a month on: theirs to change before the yes.
      const turnOn = filled(canDo("turn-on"), { text: f.text }, { a_day: f.on.a_day, spend: f.on.spend, until: addDays(localDay(), 30) });
      out.push({ fix: "out", weight: live, name: `“${f.name}” ran out of ${f.ended === "out of days" ? "days" : "money"}`, says: live ? `${live} still on the way.` : "Nothing new starts.", on: inFlow(c, f.id, f.name), can: { ...turnOn, label: "Turn it on again" } });
    }
  }
  // Only worth reading everything that happened when there's nothing better to say.
  if (out.some((x) => x.fix !== "leak" && x.fix !== "out")) return out;
  const listening = new Set([...loops.by.values()].flatMap((l) => (l.f.on && !l.f.ended && l.drawn ? startsFrom(l.drawn).map((b) => b.sort?.toLowerCase() ?? "") : [])));
  const taken = new Set(items.map((i) => i.signal));
  const today = localDay();
  const sorts = new Map<string, number>();
  for (const s of (await (await import("./signals.ts")).signalsIn(c)).values()) {
    if ((s.person && !people) || listening.has(s.sort) || taken.has(s.id) || s.sort === "visit" || (s.id.startsWith("result-") && s.ref) || s.day < addDays(today, -sortOf(s.sort).fresh)) continue;
    sorts.set(s.sort, (sorts.get(s.sort) ?? 0) + 1);
  }
  for (const [sort, n] of sorts) {
    const says = sortOf(sort).says;
    const paid = sortOf(sort).cost === "money";
    out.push({ fix: paid ? "money" : "unwatched", weight: n, name: `Nothing is on “${says}”`, says: `${n} lately, and no loop takes them.`, on: { as: "on", to: addressOf(c.product), name: c.product }, can: { ...filled(canDo("describe"), {}, { words: `When something like this happens (${says.toLowerCase()}), draft what I'd say for me to check` }), label: "Draw what happens next" } });
  }
  return out;
};
