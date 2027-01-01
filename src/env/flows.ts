// Flows (docs/adr/0042): a drawing of what should happen when something happens. Like a goal, nothing
// about the drawing has a table: each edit, each turn-on and each turn-off is a statement somebody made,
// and how a flow stands is worked out when someone looks. Only where each signal is in one is stored
// (flowstore.ts). Nothing here imports acts.ts or signals.ts outright: acts.ts imports this.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import { BETTER, sameDrawing, stillPassed } from "../core/ahead.ts";
import { fullDay, localDay, realDay, shortDay } from "../core/dates.ts";
import { drawAsk } from "../core/drawask.ts";
import { takeWay, shapeOf } from "../core/growth.ts";
import { FlowError, flowWords, goalCounts, MOST_TEXT, readFlow, troubles, type Flow } from "../core/flow.ts";
import { money } from "../core/ideas.ts";
import { moneyWords } from "../core/outcomes.ts";
import { SORTS } from "../core/signals.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { oneLine } from "../protocol/words.ts";
import type { Address, Can, Link, State, Value, Who } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { cameBack, NOTHING, type Came } from "./came.ts";
import { growthOf, loopsIn, lostElsewhere, TakeWinner, UseHere } from "./growth.ts";
import { LIVE, refOfItem, type Item, type ItemState } from "./flowstore.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows } from "./said.ts";
import { aboutPerson, postValues, startedBy, stopItem, wakeThings } from "./wakes.ts";

export interface TurnedOn {
  // The number of the want a person said yes to.
  turn: number;
  text: string;
  a_day: number;
  spend: number;
  until: string;
  by: string;
  at: string;
}
export interface FlowRead {
  id: string;
  at: Address;
  name: string;
  // The latest drawing, and the ones before it, newest first.
  text: string;
  was: { text: string; by: Who; day: string }[];
  by: Who;
  day: string;
  away: boolean;
  on: TurnedOn | null;
  // The turn-on it's running under, or last ran under.
  last: TurnedOn | null;
  spent: number;
  held: number;
  today: number;
  // When what's running took over from another drawing: who started before that says nothing about it.
  since: string | null;
  // The changes made ready for it that the person said no to.
  passed: string[];
  // On, and the drawing isn't the one that's running.
  changed: boolean;
  // Why nothing new starts, while it's on.
  ended: "out of days" | "out of money" | null;
}

const Id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/, "Use lowercase-with-dashes");
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day is YYYY-MM-DD").refine(realDay, "not a real day");
const GRAMMAR = `The drawing, as Mermaid flowchart text: one box or link a line, each box written id["kind: words"].
Boxes: signal (starts it, either something that happens: "signal: Someone signs up / signup", the word after the / is which signal: found, reply, payment, signup, cancel, fell, rose, or any event's sort, or everyone on a list, one by one: "signal: Hotels in Buffalo / row"), agent ("agent: Name / what it does / as they come, every morning or when I say / asks first or on its own"), if (goes different ways), wait ("wait: Hear back, 3" is up to 3 days), yes (stops until a person says so), split (tries two ways: "split: Two openings, 50"), page, price, money, goal, people, note.
A signal box that something leads to says it happened, for other flows to start from: give it a word of your own.
Rules go on the links out of an if: -->|"plan is pro"|, -->|"rooms over 10"|, -->|"replied"|, plain words that take judgement like -->|"asks about price"|, and one -->|"otherwise"|. A rule can end with how many are expected to go that way, a guess with ~ in front: -->|"replied, ~20%"|. "tries over 2" ends going round.
An agent joined to a list's box by -.- looks after the list: what it finds is added.
Lines of their own, after the links: %% holds <box id> <list id> puts a list that was brought in on a "row" signal. %% says <agent's box id> "<the letter>" is how an agent's words go, as one JSON string (\\n for a new line), with {name}, {any column of the list} or {a price box's id} for what differs: %% says w "Hi {name},\\n\\nIt's {price} a month."
Example:
flowchart LR
  hotels(["signal: Hotels in Buffalo / row"])
  write[["agent: Letter / write two lines to each / as they come / asks first"]]
  time["wait: Give them time, 3"]
  back{"if: Did they reply?"}
  chase[["agent: Follow up / one short nudge / as they come / asks first"]]
  price["price: A month, 49"]
  money["money: Sales"]
  bye["note: Leave them be"]
  hotels --> write
  write --> time
  time --> back
  back -->|"replied, ~20%"| price
  back -->|"tries over 1"| bye
  back -->|"otherwise"| chase
  chase --> time
  price -->|"~50%"| money
  %% says write "Hi {name},\\n\\nWe check for rodents every month, {price} a visit. Worth a look?"`;
const Draw = z.strictObject({ id: Id.optional().describe("Left out, it's made from the name"), name: z.string().trim().min(1).max(60).optional().describe("What to call it. A new one needs it"), text: z.string().min(1).max(MOST_TEXT).describe(GRAMMAR) });
const TurnOn = z.strictObject({
  text: z.string().min(1).max(MOST_TEXT).describe("The drawing as it stands now"),
  a_day: z.number().int().min(1).max(500).describe("The most things it may take in a day").meta({ title: "Most things in a day" }),
  spend: z.number().min(0).max(100_000).describe("The most Tract's own agent may spend on it in all, in dollars").meta({ title: "Most it may spend" }),
  until: Day.describe("The last day it runs, like 2027-01-31").meta({ title: "Last day" }),
});
const Nothing = z.strictObject({});
export const Pass = z.strictObject({ idea: z.enum(BETTER).describe("Which change") });
const Describe = z.strictObject({ words: z.string().trim().min(1).max(500).describe("What should happen, like: when someone cancels, find out why and draft a reply").meta({ title: "What should happen" }) });

const slug = (name: string): string => name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 60).replace(/-+$/, "");
const idOf = (on: string | undefined, input: { id?: string | undefined; name?: string | undefined }): string => {
  const p = partsOfAddress(on ?? "");
  return p.kind === "flow" ? p.id : (input.id ?? slug(input.name ?? ""));
};
// Keeping a winner and copying a loop from another product are both just drawing it.
const FLOW_WANTS = new Set(["draw", "take-winner", "use-here", "turn-on", "turn-off", "put-away", "pass"]);
const cents = (n: number): number => Math.round(n * 100) / 100;

// Every flow drawn in a product, newest drawing first. Put away ones are here too, and say so.
export const readFlows = async (gtm: Gtm, product: string, today = localDay()): Promise<FlowRead[]> => {
  const wants = (await gtm.statements.wants(product, [...FLOW_WANTS])).flatMap((k) => (k.s.is === "want" ? [{ k, s: k.s }] : []));
  if (!wants.length) return [];
  const settled = await gtm.statements.settledBy(wants.map((w) => w.k.seq));
  // Turning off and putting away count from the yes itself, so nothing starts while they're being done.
  const said = wants
    .flatMap((w) => ((a) => (a?.yes && a.state !== "failed" && (a.state === "done" || w.s.act === "turn-off" || w.s.act === "put-away") ? [{ ...w, a }] : []))(settled.get(w.k.seq)))
    .sort((x, y) => x.a.order - y.a.order);
  const flows = new Map<string, FlowRead>();
  for (const { k, s, a } of said) {
    if (s.act === "draw" || s.act === "use-here" || s.act === "take-winner") {
      let drawn: { id?: string | undefined; name?: string | undefined; text: string };
      let on = s.on;
      if (s.act === "take-winner") {
        const i = TakeWinner.safeParse(s.input);
        const had = i.success ? flows.get(partsOfAddress(s.on ?? "").id) : undefined;
        const text = i.success && had ? takeWay(had.text, i.data.box, i.data.winner) : null;
        if (text === null) continue;
        drawn = { text };
      } else {
        const i = (s.act === "draw" ? Draw : UseHere).safeParse(s.input);
        if (!i.success) continue;
        drawn = i.data;
        // Asked on the card that offered it, which isn't the flow.
        if (s.act === "use-here") on = undefined;
      }
      const id = idOf(on, drawn);
      const had = flows.get(id);
      if (!had) flows.set(id, { id, at: addressOf(product, "flow", id), name: oneLine(drawn.name ?? id), text: drawn.text, was: [], by: k.by, day: k.day, away: false, on: null, last: null, spent: 0, held: 0, today: 0, since: null, passed: [], changed: false, ended: null });
      else {
        if (had.text !== drawn.text) had.was.unshift({ text: had.text, by: had.by, day: had.day });
        if (!sameDrawing(had.text, drawn.text)) had.passed = stillPassed(had.passed);
        Object.assign(had, { name: oneLine(drawn.name ?? had.name), text: drawn.text, by: k.by, day: k.day, away: false });
      }
      continue;
    }
    // A goal or an idea is put away by the same act, at its own address.
    const on = partsOfAddress(s.on ?? "");
    const f = on.kind === "flow" ? flows.get(on.id) : undefined;
    if (!f) continue;
    if (s.act === "turn-on") {
      const i = TurnOn.safeParse(s.input);
      if (i.success && f.last && f.last.text !== i.data.text) f.since = a.at;
      if (i.success) f.last = f.on = { turn: k.seq, ...i.data, by: a.by, at: a.at };
    } else if (s.act === "pass") {
      const i = Pass.safeParse(s.input);
      if (i.success) f.passed.push(i.data.idea);
    } else {
      f.on = null;
      if (s.act === "put-away") f.away = true;
    }
  }
  const all = [...flows.values()].reverse();
  if (!all.some((f) => f.last)) return all;
  const [money, taken] = await Promise.all([gtm.flows.moneyByTurn(product), gtm.flows.takenToday(product)]);
  return all.map((f) => {
      if (!f.last) return f;
      const [m, started] = [money.get(f.last.turn) ?? { spent: 0, held: 0 }, taken.get(f.id) ?? 0];
      const spent = cents(m.spent);
      const ended = !f.on ? null : f.on.until < today ? "out of days" : f.on.spend > 0 && spent >= f.on.spend ? "out of money" : null;
      return { ...f, spent, held: cents(m.held), today: started, changed: f.on !== null && f.on.text !== f.text, ended };
  });
};

// ---- acts

const read = (text: string): Flow => {
  try {
    return readFlow(text);
  } catch (e) {
    if (e instanceof FlowError) throw new GtmError(e.message, 400, "invalid");
    throw e;
  }
};
const flowOn = async (d: Doing): Promise<FlowRead> => {
  const p = partsOfAddress(d.on ?? "");
  const f = p.kind === "flow" ? (await readFlows(d.gtm, d.space)).find((x) => x.id === p.id) : undefined;
  if (!f) throw new GtmError(`Say which flow, in \`on\`: ${addressOf(d.space, "flow", "…")}.`, 404, "not_found");
  return f;
};
const stopAll = async (d: Doing, f: FlowRead, why: string): Promise<number> => {
  let n = 0;
  // An engine can be moving one as this reads, so it's read again until none is left.
  for (let tries = 0; tries < 3; tries++) {
    const live = await d.gtm.flows.items(d.space, { flow: f.id, live: true });
    if (!live.length) break;
    for (const i of live) if (await stopItem(d.gtm, d.runner, i, why, d.by.name)) n++;
  }
  return n;
};
const stopped = (n: number): string => (n ? ` ${n} on the way ${n === 1 ? "was" : "were"} stopped.` : "");

// What the drawing agent is told: everything it needs, so it looks nothing up to get the words right.
const drawing = async (d: Doing, words: string, f: FlowRead | null): Promise<string> => {
  const [offer, flows, { readSignals }, heads] = await Promise.all([d.gtm.truth.offer(d.space), readFlows(d.gtm, d.space), import("./signals.ts"), d.gtm.brought.list(d.space)]);
  const lists = (await Promise.all(heads.slice(0, 12).map((h) => d.gtm.brought.read(d.space, h.id)))).flatMap((s) => (s && ["table", "thread", "issues"].includes(s.shape) ? [{ id: s.id, name: s.name, columns: s.fields.slice(0, 12).map((x) => x.label), items: s.items.length }] : []));
  // Only the sorts seen here are read off the signals: nothing about anybody goes into the words.
  const seen = (await readSignals(d.gtm, d.space)).map((s) => s.sort).filter((s) => !Object.hasOwn(SORTS, s));
  let stops: string[] = [];
  if (f)
    try {
      stops = troubles(readFlow(f.text)).filter((t) => t.stops).map((t) => t.says);
    } catch (e) {
      stops = [(e as Error).message];
    }
  return drawAsk({
    on: f ? f.at : addressOf(d.space),
    space: d.space,
    product: offer.name,
    what: [offer.primaryPromise, offer.offer, offer.price].filter(Boolean).join(" "),
    words,
    now: f ? { name: f.name, text: f.text, troubles: stops } : null,
    taken: flows.filter((x) => !x.away).map((x) => x.name),
    sorts: [...Object.entries(SORTS).map(([sort, s]) => ({ sort, says: s.says })), ...[...new Set(seen)].sort().map((sort) => ({ sort, says: "Has happened here" }))],
    grammar: GRAMMAR,
    lists,
  });
};

// Everything a yes to turning one on covers, in words.
export const turnOnSays = (x: z.infer<typeof TurnOn>): string => {
  const f = read(x.text);
  // The first line is this yes's name wherever it waits, so two of them have to read apart.
  const from = f.boxes.find((b) => b.kind === "signal")?.title;
  return [
    from ? `Turn on “${from}”.` : "Turn this on.",
    ...flowWords(f),
    `It takes at most ${x.a_day} ${x.a_day === 1 ? "thing" : "things"} in any 24 hours, ${x.spend ? `Tract's own agent spends at most ${money(x.spend)} on it in all` : "Tract's own agent spends nothing on it"}, and ${fullDay(x.until)} is its last day.`,
    "Tract sends nothing. An agent that shows you first waits for your yes over its exact words, and posting them is yours.",
    "An agent that doesn't show you first can read, write drafts and decide which way something goes without asking. It can't approve, send or spend your money.",
  ].join("\n\n");
};

export const FLOW_ACTS: Record<string, Act> = {
  describe: {
    label: "Say what should happen",
    input: Describe,
    where: "a product or a signal, for a new flow, or a flow, to change it",
    then: "An agent on your machine draws it, within the day's budget, or the next one that connects does. Nothing runs until you turn it on.",
    undo: "Draw it the way it was.",
    shows: (i) => Describe.parse(i).words,
    async check(_, d) {
      const p = partsOfAddress(d.on ?? "");
      if (p.kind === "flow") await flowOn(d);
      else if (p.kind && p.kind !== "signal") throw new GtmError("Say it on the product, for a new flow, or on the flow to change.", 400, "invalid");
    },
    async run(i, d) {
      const { words } = Describe.parse(i);
      const f = partsOfAddress(d.on ?? "").kind === "flow" ? await flowOn(d) : null;
      const r = await d.gtm.requests.file(d.space, [], await drawing(d, words, f), words.slice(0, 300));
      const work = addressOf(d.space, "work", String(r.id));
      if (!d.runner) return `Saved as ${work}. No agent can start from here, so it isn't drawn yet: the next one that connects picks it up.`;
      await d.runner.run(r, await d.gtm.truth.repoOf(d.space));
      return `${d.runner.name} is drawing it: ${work}.`;
    },
  },
  draw: {
    label: "Draw what should happen",
    input: Draw,
    where: "a product or a signal, for a new one, or a flow",
    needs: "nothing",
    then: "The drawing is kept. Nothing happens until a person turns it on.",
    undo: "Draw it the way it was.",
    shows: (i) => ((x) => [x.name, x.text].filter(Boolean).join("\n\n"))(Draw.parse(i)),
    async check(i, d) {
      const x = Draw.parse(i);
      read(x.text);
      const flows = await readFlows(d.gtm, d.space);
      const p = partsOfAddress(d.on ?? "");
      if (p.kind === "flow") {
        const f = await flowOn(d);
        if (x.id && x.id !== f.id) throw new GtmError("A flow keeps its id. Leave `id` out.", 400, "invalid");
        return;
      }
      // Asked on a signal, it's a new one for the product: what should follow things like it.
      if (p.kind && p.kind !== "signal") throw new GtmError("A new one is drawn on the product, and an old one on its own address.", 400, "invalid");
      const id = idOf(undefined, x);
      const had = flows.find((f) => f.id === id);
      if (had && !had.away) throw new GtmError(`There's already a flow called “${had.name}”: draw on ${had.at}, or give this one another name.`, 409, "invalid");
      if (!had && !x.name) throw new GtmError("A new one needs a name.", 400, "invalid");
      if (!id) throw new GtmError("Give it an id too: lowercase-with-dashes.", 400, "invalid");
    },
    async run(i, d) {
      const x = Draw.parse(i);
      const stops = troubles(read(x.text)).filter((t) => t.stops);
      return `It's drawn: ${addressOf(d.space, "flow", idOf(d.on ?? undefined, x))}.${stops.length ? ` Before it can be turned on: ${stops.map((t) => t.says).join(" ")}` : ""}`;
    },
  },
  "turn-on": {
    label: "Turn it on",
    input: TurnOn,
    where: "a flow",
    ahead: false,
    then: "It acts on what happens from now on, inside these limits.",
    undo: "Turn it off. What was already done stays done.",
    shows: (i) => turnOnSays(TurnOn.parse(i)),
    async check(i, d) {
      const x = TurnOn.parse(i);
      const f = await flowOn(d);
      if (f.away) throw new GtmError("It was put away. Draw it again first.", 409, "invalid");
      if (x.text !== f.text) throw new GtmError("That isn't the drawing as it stands. Read it again, then ask with its text as it is now.", 409, "invalid");
      const stops = troubles(read(x.text)).filter((t) => t.stops);
      if (stops.length) throw new GtmError(stops.map((t) => t.says).join(" "), 400, "invalid");
      for (const b of read(x.text).boxes) if (b.holds && !(await d.gtm.brought.read(d.space, b.holds))) throw new GtmError(`The list on “${b.title}” isn't here any more. Give it another.`, 400, "invalid");
      if (x.until < localDay()) throw new GtmError(`${x.until} has passed.`, 400, "invalid");
    },
    async run(i, d) {
      const x = TurnOn.parse(i);
      const f = await flowOn(d);
      if (f.away) throw new GtmError("It was put away since this was asked.", 409, "invalid");
      if (x.until < localDay()) throw new GtmError(`${x.until} has passed.`, 409, "invalid");
      return `“${f.name}” is on until ${shortDay(x.until)}.`;
    },
  },
  "turn-off": {
    label: "Turn it off",
    input: Nothing,
    where: "a flow that's on",
    needs: "nothing",
    then: "Everything on the way stops, and so do the agents Tract started for it.",
    undo: "Turn it on again. What was stopped stays stopped.",
    shows: () => "Turn it off",
    check: async (_, d) => {
      if (!(await flowOn(d)).on) throw new GtmError("It isn't on.", 409, "invalid");
    },
    async run(_, d) {
      const f = await flowOn(d);
      return `“${f.name}” is off.${stopped(await stopAll(d, f, "It was turned off"))}`;
    },
  },
  pass: {
    label: "Not this",
    input: Pass,
    where: "a flow with a change made ready for it",
    then: "That change isn't offered for it again.",
    undo: "Draw it yourself.",
    shows: () => "Leave that change out",
    async check(_, d) {
      await flowOn(d);
    },
    run: async (_, d) => `“${(await flowOn(d)).name}” stays as it is.`,
  },
  "put-away": {
    label: "Put it away",
    input: Nothing,
    where: "a flow",
    needs: "nothing",
    then: "It's turned off and leaves what's in front of you. Its drawing is kept.",
    undo: "Draw it again.",
    shows: () => "Put the flow away",
    check: async (_, d) => {
      if ((await flowOn(d)).away) throw new GtmError("It's put away already.", 409, "invalid");
    },
    async run(_, d) {
      const f = await flowOn(d);
      return `“${f.name}” is put away.${stopped(await stopAll(d, f, "It was put away"))}`;
    },
  },
};

// `put-away` is one act: a goal or an idea goes with why, which a person reads first; a flow just goes.
const Why = z.strictObject({ why: z.string().trim().min(1).max(300).optional() });
export const putAwayAct = (idea: Act): Act => {
  const flow = FLOW_ACTS["put-away"] as Act;
  const of = (d: Doing): Act => (partsOfAddress(d.on ?? "").kind === "flow" ? flow : idea);
  return {
    ...idea,
    input: Why,
    // What's offered beside a goal or an idea still asks why. A flow offers its own, with nothing to fill in.
    form: idea.input,
    where: "a goal, an idea, a piece of evidence, or a flow",
    needs: (i) => (i.why === undefined ? "nothing" : "yes"),
    shows: (i, by, packs) => (i.why === undefined ? flow.shows(i, by, packs) : idea.shows(i, by, packs)),
    async check(i, d) {
      const a = of(d);
      if (a === flow && i.why !== undefined) throw new GtmError("A flow is put away with nothing said. Leave `why` out.", 400, "invalid");
      await a.check?.(i, d);
      if (a === idea && i.why === undefined) throw new GtmError("Say why it's put away, in `why`.", 400, "invalid");
    },
    run: (i, d) => of(d).run(i, d),
  };
};

// ---- what's shown

interface All {
  flows: FlowRead[];
  items: Item[];
  came: Map<number, Came>;
}
const reads = new WeakMap<Ctx, Promise<All>>();
export const flowsIn = (c: Ctx): Promise<All> => {
  let r = reads.get(c);
  if (!r)
    reads.set(c, (r = (async () => {
      const flows = await readFlows(c.gtm, c.product);
      const items = flows.length ? await c.gtm.flows.items(c.product) : [];
      const came = items.length ? await cameBack(c.gtm, c.product, items) : new Map<number, Came>();
      return { flows, items, came };
    })()));
  return r;
};

const stateOf = (f: FlowRead): State => {
  if (f.ended) return { id: "ended", label: f.ended === "out of days" ? "Out of days" : "Out of money", tone: "bad" };
  if (f.on) return f.changed ? { id: "changed", label: "On, and redrawn since", tone: "wait" } : { id: "on", label: "On", tone: "good" };
  return f.last || f.away ? { id: "off", label: f.away ? "Put away" : "Off", tone: "quiet" } : { id: "drawing", label: "Only a drawing", tone: "quiet" };
};
// One currency is a number; more than one can't be added, so they're said side by side.
const moneyValue = (id: string, label: string, came: Came[]): Value => {
  const by = new Map<string, number>();
  // A loop that comes round again holds two items one payment counts for.
  for (const x of new Map(came.flatMap((c) => c.on).map((x) => [x.id, x])).values()) if (x.paid && x.currency) by.set(x.currency, cents((by.get(x.currency) ?? 0) + x.value));
  const [one, more] = [...by];
  if (more) return { id, label, value: [...by].map(([cur, n]) => moneyWords(cur, n)).join(", ") };
  return { id, label, value: one?.[1] ?? 0, unit: !one || one[0] === "USD" ? "$" : one[0] };
};
const flowThing = (f: FlowRead, { items, came }: All, canDo: (id: string) => Can, grew?: ReturnType<typeof growthOf>): Draft => {
  const mine = items.filter((i) => i.flow === f.id);
  const back = mine.map((i) => came.get(i.id) ?? NOTHING);
  const [paid, replied] = [back.filter((c) => c.paid).length, back.filter((c) => c.replied).length];
  const live = mine.filter((i) => LIVE.includes(i.state));
  let drawn: Flow | null = null;
  try {
    drawn = readFlow(f.on?.text ?? f.text);
  } catch {
    // A drawing from before the rules changed: it's shown as it is.
  }
  const here = new Map<string, number>();
  const been = new Map<string, number>();
  for (const i of live) here.set(i.walker.at, (here.get(i.walker.at) ?? 0) + 1);
  for (const i of mine) for (const box of Object.keys(i.walker.visits)) been.set(box, (been.get(box) ?? 0) + 1);
  const title = (id: string) => drawn?.boxes.find((b) => b.id === id)?.title ?? id;
  const wrong = (() => {
    try {
      return troubles(readFlow(f.text));
    } catch (e) {
      return [{ box: null, says: (e as Error).message, stops: true }];
    }
  })();
  const says = f.away ? "Put away. Drawing it again brings it back."
    : f.ended ? `${f.ended === "out of days" ? "Its last day has passed" : "Its money is spent"}, so nothing new starts.${live.length ? ` ${live.length} still on the way.` : ""}`
    : f.on ? `${live.length ? `${live.length} on the way` : "Nothing on the way"}, on until ${shortDay(f.on.until)}.${f.changed ? " The drawing has changed since: turn it on again to run the new one." : ""}`
    : f.last ? "Off. Turn it on and it acts on what happens from then." : "Nothing happens until it's turned on.";
  const values: Value[] = [
    { id: "drawing", label: "The drawing", value: f.text },
    { id: "on-text", label: "What's running", value: f.on?.text ?? null },
    ...[...here].map(([box, n]): Value => ({ id: `here:${box}`, label: `Now at ${title(box)}`, value: n })),
    ...[...been].map(([box, n]): Value => ({ id: `been:${box}`, label: `Got to ${title(box)}`, value: n })),
    ...(f.last ? [
      { id: "a-day", label: "Most in a day", value: f.last.a_day },
      { id: "spend", label: "Most it may spend", value: f.last.spend, unit: "$" },
      { id: "until", label: "Last day", value: f.last.until },
      { id: "spent", label: "Spent", value: f.spent, unit: "$" },
      { id: "held", label: "Set aside for what's going on now", value: f.held, unit: "$" },
      { id: "today", label: "Taken in 24 hours", value: f.today },
      { id: "paid", label: "Paid", value: paid },
      { id: "replied", label: "Replied", value: replied },
      moneyValue("amount", "Came in", back),
    ] : []),
  ];
  // What each goal has so far, counted the way its own words ask.
  for (const g of drawn?.boxes.filter((b) => b.kind === "goal") ?? []) {
    const as = goalCounts(g.title);
    const v: Value = as === "money" ? moneyValue(`goal:${g.id}`, g.title, back) : { id: `goal:${g.id}`, label: g.title, value: as === "paying" ? paid : as === "replies" ? replied : (been.get(g.id) ?? 0) };
    values.push(v, { id: `goal-as:${g.id}`, label: "Counted as", value: as });
  }
  const turnOn = canDo("turn-on");
  const schema = turnOn.input as { properties?: Record<string, unknown> } | undefined;
  const can: Can[] = [
    ...(grew?.can ?? []),
    canDo("draw"),
    ...(f.away ? [] : [canDo("describe")]),
    // The drawing is filled in for whoever turns it on: nobody types it.
    ...((!f.on || f.changed || f.ended) && !f.away && !wrong.some((t) => t.stops) ? [{ ...turnOn, input: { ...schema, properties: { ...schema?.properties, text: { type: "string", const: f.text } } } }] : []),
    ...(f.on ? [canDo("turn-off")] : []),
    ...(f.away ? [] : [{ ...canDo("put-away"), input: { type: "object", properties: {}, additionalProperties: false }, needs: "nothing" as const, then: FLOW_ACTS["put-away"]?.then ?? "", undo: FLOW_ACTS["put-away"]?.undo ?? null }]),
  ];
  return { at: f.at, kind: "flow", name: f.name, says, day: f.day, by: f.by, state: stateOf(f), values: [...values, ...(grew?.values ?? [])], ...(grew?.links.length ? { links: grew.links } : {}), more: [...wrong.map((t) => t.says), ...(grew?.more ?? []), ...(drawn ? flowWords(drawn) : [])], can };
};

const STEPS_SHOWN = 50;
const ITEM: Record<ItemState, State> = {
  going: { id: "going", label: "On its way", tone: "wait" },
  waiting: { id: "waiting", label: "Waiting a few days", tone: "wait" },
  agent: { id: "agent", label: "An agent's turn", tone: "wait" },
  person: { id: "person", label: "Waiting for your yes", tone: "wait" },
  post: { id: "post", label: "Yours to post", tone: "wait" },
  theirs: { id: "theirs", label: "Up to them", tone: "quiet" },
  done: { id: "done", label: "Arrived", tone: "good" },
  stopped: { id: "stopped", label: "Stopped", tone: "quiet" },
};
// Only the ones this speaker may see: what's about a person stays with whoever may see people.
const visible = async (c: Ctx, items: Item[]): Promise<Item[]> => {
  if (allows(c.from.people, c.product) || !items.length) return items;
  const sigs = await (await import("./signals.ts")).signalsIn(c);
  return items.filter((i) => !aboutPerson(i, sigs.get(i.signal)));
};
const stepThings = async (c: Ctx, items: Item[]): Promise<Draft[]> => {
  const [moves, all, { canDo }] = await Promise.all([c.gtm.flows.moves(items.map((i) => i.id)), flowsIn(c), import("./acts.ts")]);
  return items.map((i): Draft => {
    const flow = all.flows.find((f) => f.id === i.flow);
    const links: Link[] = [{ as: "about", to: startedBy(c.product, i.signal), name: i.name }, { as: "in", to: addressOf(c.product, "flow", i.flow), name: flow?.name ?? i.flow }];
    return {
      at: addressOf(c.product, "step", String(i.id)), kind: "step", name: i.name, says: i.why || ITEM[i.state].label, day: i.movedAt.slice(0, 10), state: ITEM[i.state],
      values: [{ id: "box", label: "Box", value: i.walker.at }, { id: "flow", label: "Flow", value: i.flow }, { id: "ref", label: "Name on its links", value: refOfItem(i.id) }, ...postValues(i), { id: "paid", label: "Paid", value: all.came.get(i.id)?.paid ? "yes" : null }, { id: "replied", label: "Replied", value: all.came.get(i.id)?.replied ? "yes" : null }, moneyValue("amount", "Came in", [all.came.get(i.id) ?? NOTHING])],
      links,
      more: [...(i.walker.posted ?? []).map((p) => `Sent ${shortDay(p.on)}: “${oneLine(p.words)}”`), ...moves.filter((m) => m.item === i.id).map((m) => `${m.from} to ${m.to}: ${m.why} (${m.by})`)],
      can: [canDo("heard")],
    };
  });
};

// With what each has come to, and whether the same loop was tried and lost in another product.
const withGrowth = async (c: Ctx, flows: FlowRead[]): Promise<Draft[]> => {
  if (!flows.length) return [];
  const [{ canDo }, all, loops, lost] = await Promise.all([import("./acts.ts"), flowsIn(c), loopsIn(c), lostElsewhere(c)]);
  return flows.map((f) => {
    const l = loops.by.get(f.id);
    let warn: string | undefined;
    try {
      warn = lost.size ? lost.get(shapeOf(readFlow(f.text))) : undefined;
    } catch {
      // A drawing that can't be read has no shape.
    }
    return flowThing(f, all, canDo, l && growthOf(c.product, l, loops.unit, warn, canDo));
  });
};
// One on its way, as a dot: enough to place it, and no more. Its moves are read when it's opened.
const dot = (c: Ctx, i: Item, can: Can): Draft => ({
  at: addressOf(c.product, "step", String(i.id)), kind: "step", name: i.name, says: i.why || ITEM[i.state].label, day: i.movedAt.slice(0, 10), state: ITEM[i.state],
  values: [{ id: "box", label: "Box", value: i.walker.at }, { id: "flow", label: "Flow", value: i.flow }, { id: "since", label: "Here since", value: new Date(i.walker.since).toISOString() }, { id: "ref", label: "Name on its links", value: refOfItem(i.id) }],
  links: [{ as: "about", to: startedBy(c.product, i.signal), name: i.name }],
  can: [can],
});

// acts.ts and signals.ts import this file, so what's needed from them is asked for when something is looked at.
export const FLOWS: Kind = {
  id: "flow", one: "Flow", many: "What happens when", says: "A drawing of what should happen when something happens. It does nothing until a person turns it on.",
  async list(c) {
    const all = await flowsIn(c);
    return withGrowth(c, all.flows.filter((f) => !f.away));
  },
  async get(c, id) {
    const f = (await flowsIn(c)).flows.find((x) => x.id === id);
    return f ? ((await withGrowth(c, [f]))[0] ?? null) : null;
  },
  async inside(c, id) {
    const all = await flowsIn(c);
    const items = await visible(c, all.items.filter((i) => i.flow === id).slice(0, STEPS_SHOWN));
    const mine = new Set(items.map((i) => startedBy(c.product, i.signal)));
    const signals = mine.size ? (await (await import("./signals.ts")).SIGNALS.list(c)).filter((s) => mine.has(s.at)) : [];
    return [{ kind: "wake", things: await wakeThings(c, { flow: id }) }, { kind: "signal", things: signals }, { kind: "step", things: await stepThings(c, items) }];
  },
};
export const STEPS: Kind = {
  id: "step", one: "Step", many: "Where things are", says: "One thing on its way through a flow: where it is, why, and the steps it took.",
  // The ones on their way, listed when asked for.
  asked: true,
  async list(c) {
    const [{ canDo }, items] = await Promise.all([import("./acts.ts"), flowsIn(c).then((a) => visible(c, a.items.filter((i) => LIVE.includes(i.state))))]);
    const heard = canDo("heard");
    return items.map((i) => dot(c, i, heard));
  },
  async get(c, id) {
    const i = /^[1-9]\d{0,14}$/.test(id) ? await c.gtm.flows.item(Number(id)) : null;
    if (!i || i.space !== c.product || !(await visible(c, [i])).length) return null;
    const [t] = await stepThings(c, [i]);
    if (!t) return null;
    const text = (k: string) => (typeof i.walker.facts[k] === "string" ? i.walker.facts[k] : null);
    return { ...t, values: [...(t.values ?? []), { id: "since", label: "Here since", value: new Date(i.walker.since).toISOString() }, { id: "who", label: "Who", value: text("who") }, { id: "said", label: "What they said", value: text("said") }] };
  },
};
