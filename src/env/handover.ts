// A goal a person hands over: "sell 10 kits by March, spend $150 at most, and you may do these things".
// One signed yes covers it (docs/adr/0039). After that, whatever is done for the goal inside those limits
// doesn't wait, whichever agent does it, so agents can stop, start and be swapped without losing it.
// Nothing here is stored: the limits are the want they said yes to, what's spent and what's sold are
// worked out each time from what was said and what came back, and past a limit everything waits again.

import { z } from "zod";
import type { Gtm } from "../app.ts";
import type { AgentRunner } from "../canvas/runner.ts";
import { BUDGETS_USD } from "../canvas/runner.ts";
import { dropLease, takeLease } from "../canvas/schedule.ts";
import { fullDay, localDay, realDay, shortDay } from "../core/dates.ts";
import { money } from "../core/ideas.ts";
import { atMs, countOf } from "../core/outcomes.ts";
import { roundAsk } from "../core/rounds.ts";
import { newId, partsOfAddress } from "../protocol/client.ts";
import type { Address, State, Value } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { made, readThinking, send, type GoalRead } from "./ideas.ts";
import type { Env } from "./index.ts";
import { packActWords, plainAddress, saidAt, type GrantedPack, type Kept, type Settled, type SettledState, type Speaker } from "./said.ts";

export const ROUND = "round";
export const goalMark = (seq: number): string => `goal:${seq}`;

// What of Tract's own can be handed over, and the most one costs in agents' work. Left out on purpose:
// what a person reads each time (`ahead: false`), and what goes on spending after the goal has ended
// (a list kept filled, a version that looks for people daily).
export const MAY: Record<string, { says: string; most: number }> = {
  explore: { says: "look for new ideas", most: BUDGETS_USD.board },
  challenge: { says: "try to prove an idea wrong", most: BUDGETS_USD.board },
  work: { says: "have an agent do a piece of work", most: BUDGETS_USD.board },
  code: { says: "change the product's code, as a pull request you merge", most: BUDGETS_USD.change },
  publish: { says: "put out words you've already approved", most: BUDGETS_USD.mail },
};
const ROUND_MOST = BUDGETS_USD.board;

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day is YYYY-MM-DD").refine(realDay, "not a real day");
const HandIn = z
  .strictObject({
    sales: z.number().int().min(1).max(1_000_000).optional().describe("How many sales reach it. Give this or an amount earned").meta({ title: "Sales to reach" }),
    earn: z.number().positive().max(1_000_000_000).optional().describe("How much it has to earn, in US dollars").meta({ title: "Or dollars to earn" }),
    spend: z.number().min(1).max(100_000).describe("The most it may spend in all, in dollars, agents' work included").meta({ title: "Most it may spend" }),
    until: Day.describe("The last day it holds, like 2027-01-31").meta({ title: "Last day" }),
    may: z.array(z.string().trim().min(1).max(160)).min(1).max(30).describe("What it may do without asking you").meta({ title: "What it may do" }),
    a_day: z.number().int().min(1).max(200).default(10).describe("The most things it may do in a day").meta({ title: "Most things in a day" }),
    rules: z.string().trim().max(600).default("").describe("What it must never do, or always do").meta({ title: "Your rules" }),
  })
  .refine((h) => (h.sales === undefined) !== (h.earn === undefined), "Say what reaches it: a number of sales, or an amount earned. One of the two");
export type HandInput = z.infer<typeof HandIn>;
const Nothing = z.strictObject({});

// ---- where it stands

export interface Item {
  seq: number;
  act: string;
  by: string;
  // Whether the handed-over goal covered it, or a person said yes to it on its own.
  covered: boolean;
  at: string;
  state: SettledState;
  says: string;
  // Still able to cost this much, and what it did cost, in dollars.
  holds: number;
  spent: number;
  // It cost more than it said it would.
  over: boolean;
  work: number | null;
  change: number | null;
}
export interface Handed extends HandInput {
  seq: number;
  goal: Address;
  by: string;
  since: string;
  items: Item[];
  spent: number;
  held: number;
  left: number;
  // Covered and started in the last 24 hours.
  today: number;
  // Payments since it was handed over that a receipt or a person vouched for, and how many of them came
  // through words drafted for it.
  sold: number;
  earned: number;
  ours: number;
  is: "going" | "reached" | "late" | "spent" | "stopped";
}
const cents = (n: number): number => Math.round(n * 100) / 100;
const HOURS_24 = 86_400_000;
const changeIn = (says: string): number | null => Number(/as change (\d+)\./.exec(says)?.[1] ?? 0) || null;

type Want = Kept & { s: Extract<Kept["s"], { is: "want" }> };
type Did = Extract<Kept["s"], { is: "did" }>;
const onOf = (k: Want): Address | undefined => (k.s.on === undefined ? undefined : plainAddress(k.s.on));
const goalOf = (k: Want): Address | undefined => (k.s.act === ROUND ? onOf(k) : k.s.for === undefined ? undefined : plainAddress(k.s.for));

// What one thing done without asking may still cost, and what it did cost. Also what a standing
// authority counts its dollars with (./authority.ts).
export const costOf = async (gtm: Gtm, product: string, k: Want, s: Settled, known?: Did[], mark = s.over): Promise<Item> => {
  const { act } = k.s;
  const base = { seq: k.seq, act, by: k.by.name, covered: s.over === mark, at: s.at, state: s.state, says: s.says, over: false, work: null, change: null };
  const most = act === ROUND ? ROUND_MOST : Object.hasOwn(MAY, act) ? (MAY[act]?.most ?? 0) : null;
  // A pack's: what it may cost stays held until its maker says what it did cost. Not said, it cost it all.
  if (most === null) {
    const may = k.s.spends ?? 0;
    if (s.state === "started" || s.state === "approved") return { ...base, holds: may, spent: 0 };
    const dids = known ?? (await gtm.statements.list(product, { is: ["did"] })).flatMap((d) => (d.s.is === "did" && d.s.for ? [d.s] : []));
    const spent = dids.find((d) => d.for !== undefined && plainAddress(d.for) === saidAt(product, k.seq))?.spent ?? may;
    return { ...base, holds: 0, spent, over: spent > may };
  }
  // Tract's own never started, so it cost nothing.
  if (s.state === "failed") return { ...base, holds: 0, spent: 0 };
  const change = act === "code" ? changeIn(s.says) : null;
  if (change) {
    const c = await gtm.changes.get(change).catch(() => null);
    const waits = c?.status === "proposed" || c?.status === "running";
    return { ...base, change, holds: waits ? most : 0, spent: waits ? 0 : (c?.costUsd ?? (c?.status === "dismissed" && c.request === null ? 0 : most)) };
  }
  const work = Number(partsOfAddress(made(s.says, product, "work") ?? "").id) || null;
  const r = work ? await gtm.requests.get(work).catch(() => null) : null;
  const waits = r?.status === "open" || r?.status === "running" || s.state === "started";
  // Whoever ran it couldn't say what it cost: it counts as the most it could have.
  return { ...base, work, holds: waits ? most : 0, spent: waits ? 0 : (r?.costUsd ?? most) };
};

// Every goal handed over in a product, as its latest hand-over left it.
export const readHanded = async (gtm: Gtm, product: string, goals: Pick<GoalRead, "at" | "away">[], today = localDay(), now = Date.now()): Promise<Map<Address, Handed>> => {
  const said = gtm.statements;
  const wants = (await said.list(product, { is: ["want"] })).filter((k): k is Want => k.s.is === "want");
  const about = wants.filter((k) => k.s.act === "hand-over" || k.s.act === "take-back" || k.s.act === "revoke" || goalOf(k) !== undefined);
  const out = new Map<Address, Handed>();
  if (!about.some((k) => k.s.act === "hand-over")) return out;
  const settled = await said.settledBy(about.map((k) => k.seq));
  const yes = about.flatMap((k): { k: Want; s: Settled }[] => ((s) => (s?.yes ? [{ k, s }] : []))(settled.get(k.seq))).sort((a, b) => a.s.order - b.s.order);
  const dids = (await said.list(product, { is: ["did"] })).flatMap((k) => (k.s.is === "did" && k.s.for ? [k.s] : []));
  for (const g of goals) {
    const last = yes.filter((x) => x.k.s.act === "hand-over" && onOf(x.k) === g.at && x.s.state === "done").at(-1);
    if (!last) continue;
    const h = HandIn.safeParse(last.k.s.input);
    if (!h.success) continue;
    const after = yes.filter((x) => x.s.order > last.s.order);
    const stopped = g.away !== null || after.some((x) => (x.k.s.act === "take-back" && onOf(x.k) === g.at) || (x.k.s.act === "revoke" && x.k.s.input?.authority === last.k.seq));
    const mark = goalMark(last.k.seq);
    const mine = after.filter((x) => goalOf(x.k) === g.at && x.k.s.act !== "take-back");
    const items = await Promise.all(
      mine.filter((x) => x.s.over !== "").map(({ k, s }) => costOf(gtm, product, k, s, dids, mark)),
    );
    const drafts = new Set(mine.flatMap((x) => (x.k.s.act === "draft" && typeof x.k.s.input?.id === "string" ? [x.k.s.input.id] : [])));
    const since = localDay(atMs(last.s.at));
    // Only what a person or Stripe's own receipt says happened is in here (docs/adr/0037), and only what
    // was written down since: what was there before was never this goal's.
    const came = (await gtm.outcomes.list(product, { since })).filter((o) => o.createdAt >= last.s.at && (o.kind === "payment" || o.kind === "donation"));
    const paid = came.filter((o) => o.kind === "payment");
    const count = (os: typeof paid) => os.reduce((n, o) => n + countOf(o), 0);
    const sold = count(paid);
    const earned = cents(came.filter((o) => o.currency === "USD").reduce((n, o) => n + o.value, 0));
    const [spent, held] = [cents(items.reduce((n, i) => n + i.spent, 0)), cents(items.reduce((n, i) => n + i.holds, 0))];
    const left = cents(Math.max(0, h.data.spend - spent - held));
    const reached = h.data.sales !== undefined ? sold >= h.data.sales : earned >= (h.data.earn ?? Infinity);
    out.set(g.at, {
      ...h.data, seq: last.k.seq, goal: g.at, by: last.s.by, since, items, spent, held, left, sold, earned, ours: count(paid.filter((o) => drafts.has(o.ref))),
      today: items.filter((i) => i.covered && now - atMs(i.at) < HOURS_24).length,
      is: stopped ? "stopped" : reached ? "reached" : h.data.until < today ? "late" : left < ROUND_MOST && held === 0 ? "spent" : "going",
    });
  }
  return out;
};

const ENDED: Record<Exclude<Handed["is"], "going">, string> = { reached: "The goal is reached", late: "The goal's last day has passed", spent: "The goal's money is spent", stopped: "The goal was taken back" };
const packAct = (packs: GrantedPack[], act: string) => packs.flatMap((g) => (g.pack.acts ?? []).map((a) => ({ g, a }))).find((x) => x.a.id === act);

// The yes that covers this ask, or why the goal doesn't. Read inside the transaction that uses it up, so two
// agents can't both have the last dollar.
export const goalFor = async (gtm: Gtm, product: string, goal: Address, act: string, spends: number, today: string): Promise<{ seq: number; by: string } | { why: string } | null> => {
  const g = (await readThinking(gtm, product)).goals.find((x) => x.at === goal);
  const h = g && (await readHanded(gtm, product, [g], today)).get(goal);
  if (!h) return null;
  if (h.is !== "going") return { why: `${ENDED[h.is]}, so this waits for the person.` };
  if (act !== ROUND && !h.may.includes(act)) return { why: "That isn't one of the things the goal was handed over with." };
  const own = act === ROUND ? ROUND_MOST : Object.hasOwn(MAY, act) ? (MAY[act]?.most ?? 0) : null;
  if (own === null) {
    const pack = packAct(await gtm.statements.packs(), act);
    const orders = await gtm.statements.settledBy([h.seq, ...(pack ? [pack.g.want] : [])]);
    // A pack put in again since then may mean something else by it.
    if (!pack || (orders.get(pack.g.want)?.order ?? 0) > (orders.get(h.seq)?.order ?? 0)) return { why: "The pack that does this changed after the goal was handed over." };
  }
  const cost = own ?? spends;
  if (cost > h.left) return { why: `It could cost ${money(cost)}, and the goal has ${money(h.left)} left.` };
  if (h.today >= h.a_day) return { why: `The goal has done its ${h.a_day} for the last 24 hours.` };
  return { seq: h.seq, by: h.by };
};

// ---- how it's shown

const targetWords = (h: HandInput): string => (h.earn !== undefined ? `${money(h.earn)} earned` : `${h.sales ?? 0} ${h.sales === 1 ? "sale" : "sales"}`);
export const progressWords = (h: Handed): string => (h.earn !== undefined ? `${money(h.earned)} of ${money(h.earn)} earned` : `${h.sold} of ${targetWords(h)}`);
const STATES: Record<Handed["is"], State> = {
  going: { id: "handed", label: "Handed over", tone: "wait" },
  reached: { id: "reached", label: "Reached", tone: "good" },
  late: { id: "late", label: "Out of time", tone: "bad" },
  spent: { id: "spent", label: "Out of money", tone: "bad" },
  stopped: { id: "stopped", label: "Taken back", tone: "quiet" },
};
export const handedState = (h: Handed): State => STATES[h.is];

export const handedValues = (h: Handed): Value[] => [
  { id: "target", label: "Reached at", value: targetWords(h) },
  { id: "so-far", label: "So far", value: h.earn !== undefined ? h.earned : h.sold, ...(h.earn !== undefined ? { unit: "$" } : { unit: h.sold === 1 ? "sale" : "sales" }) },
  { id: "ours", label: "Sales through words drafted for it", value: h.ours },
  { id: "spent", label: "Spent", value: h.spent, unit: "$" },
  ...(h.held ? [{ id: "held", label: "Set aside for what's going on now", value: h.held, unit: "$" }] : []),
  { id: "left", label: "Left to spend", value: h.left, unit: "$" },
  { id: "until", label: "Ends", value: fullDay(h.until) },
  { id: "today", label: "Done without asking in 24 hours", value: `${h.today} of ${h.a_day}` },
];
const mayWords = (act: string, packs: GrantedPack[]): string => {
  return Object.hasOwn(MAY, act) ? (MAY[act]?.says ?? act) : packActWords(packs, act);
};
export const handedMore = (h: Handed, packs: GrantedPack[]): string[] => [
  `${h.by} handed it over on ${fullDay(h.since)}. Until it ends, agents may ${h.may.map((a) => mayWords(a, packs)).join("; ")}.`,
  ...(h.rules ? [`Your rules: ${h.rules}`] : []),
  ...(h.sold === 0 ? ["A sale counts once Stripe shows it or you say it happened. An agent's word isn't enough."] : []),
  ...(h.items.some((i) => i.over) ? ["Something cost more than it said it would, and that's in what was spent."] : []),
];
// The form for handing one over, with what can be allowed here by name, packs' acts too.
export const handInput = (base: Record<string, unknown>, packs: GrantedPack[]): Record<string, unknown> => {
  const props = base.properties as Record<string, Record<string, unknown>>;
  const options = [...Object.entries(MAY).map(([act, m]) => ({ const: act, title: `${m.says.charAt(0).toUpperCase()}${m.says.slice(1)}` })), ...packs.flatMap((g) => (g.pack.acts ?? []).map((a) => ({ const: a.id, title: `${a.label} (${g.pack.name}${a.spends ? ", spends money" : ""})` })))];
  return { ...base, properties: { ...props, may: { ...props.may, items: { type: "string", oneOf: options } } } };
};

// ---- acts

const goalOn = async (d: Doing): Promise<{ g: GoalRead; h: Handed | null }> => {
  const g = (await readThinking(d.gtm, d.space)).goals.find((x) => x.at === plainAddress(d.on ?? ""));
  if (!g) throw new GtmError("Say which goal, in `on`.", 404, "not_found");
  return { g, h: (await readHanded(d.gtm, d.space, [g])).get(g.at) ?? null };
};
// What was allowed and hasn't been done is called off, and what's running is stopped.
export const callOff = async (d: Doing, items: Item[], why = "the goal was taken back"): Promise<number> => {
  let n = 0;
  for (const i of items) {
    if (i.state === "approved") await d.gtm.statements.became(i.seq, "failed", `Called off: ${why} before this was done.`);
    else if (i.work !== null && i.holds > 0) {
      d.runner?.stop(i.work);
      await d.gtm.requests.cancel(i.work).catch(() => undefined);
    } else if (i.change !== null && (await d.gtm.changes.get(i.change).catch(() => null))?.status === "proposed") await d.gtm.changes.dismiss(i.change);
    else continue;
    n++;
  }
  return n;
};
export const HANDOVER_ACTS: Record<string, Act> = {
  "hand-over": {
    label: "Hand it over",
    input: HandIn,
    where: "a goal",
    ahead: false,
    then: "Agents work on it by themselves, a round a day while Tract runs, inside the limits you set. Past any of them, they ask.",
    undo: "Take it back any time. What was already done stays done.",
    shows(i, _, packs) {
      const h = HandIn.parse(i);
      return [
        `Until ${fullDay(h.until)}, or ${targetWords(h)}, or ${money(h.spend)} spent, whichever comes first, any agent connected here may do these for this goal without asking you:`,
        h.may.map((a) => `- ${mayWords(a, packs)}`).join("\n"),
        `Up to ${h.a_day} of them in any 24 hours. Tract works on it a round a day while it runs, and each round's cost comes out of the ${money(h.spend)}.`,
        ...(h.rules ? [`Your rules: ${h.rules}`] : []),
        "What a pack spends, it's trusted to report. It still can't approve words, confirm a payment, or write to anyone from your accounts. Handing it over again replaces these limits and counts from zero.",
      ].join("\n\n");
    },
    async check(i, d) {
      const h = HandIn.parse(i);
      const { g } = await goalOn(d);
      if (g.away) throw new GtmError("It was put away. Bring it back first.", 409, "invalid");
      if (h.until < localDay()) throw new GtmError(`${h.until} has passed.`, 400, "invalid");
      const packs = await d.gtm.statements.packs();
      const no = h.may.find((a) => !Object.hasOwn(MAY, a) && !packAct(packs, a));
      if (no) throw new GtmError(`${no} can't be handed over. There's ${[...Object.keys(MAY), ...packs.flatMap((p) => (p.pack.acts ?? []).map((a) => a.id))].join(", ")}.`, 403, "not_allowed");
    },
    run: async (i) => `It's handed over until ${shortDay(HandIn.parse(i).until)}.`,
  },
  "take-back": {
    label: "Take it back",
    input: Nothing,
    where: "a goal that was handed over",
    needs: "nothing",
    then: "Agents have to ask for everything again, at once. What's running for it is stopped.",
    undo: "Hand it over again.",
    shows: () => "Take the goal back",
    async check(_, d) {
      if (!(await goalOn(d)).h) throw new GtmError("It isn't handed over.", 409, "invalid");
    },
    async run(_, d) {
      const { h } = await goalOn(d);
      const n = h ? await callOff(d, h.items) : 0;
      return `It's yours again.${n ? ` ${n} ${n === 1 ? "thing was" : "things were"} called off.` : ""}`;
    },
  },
  [ROUND]: {
    label: "Work on it now",
    input: Nothing,
    where: "a goal that was handed over",
    ahead: false,
    then: "An agent does one round: looks at where it stands, finds what's in the way, and does something about it inside the limits.",
    undo: "Stop it any time.",
    shows: () => "Work on it now",
    async check(_, d) {
      const { h } = await goalOn(d);
      if (h?.is !== "going") throw new GtmError(h ? `${ENDED[h.is as "late"]}. Hand it over again to go on.` : "Hand it over first, with its limits.", 409, "invalid");
      if (h.items.some((i) => i.act === ROUND && i.holds > 0 && i.work !== null)) throw new GtmError("An agent is already working on it.", 409, "invalid");
    },
    async run(_, d) {
      const { g, h } = await goalOn(d);
      if (!h) throw new GtmError("Hand it over first, with its limits.", 409, "invalid");
      const packs = await d.gtm.statements.packs();
      const rounds = (await Promise.all(h.items.filter((i) => i.act === ROUND && i.work !== null).slice(-6).map((i) => d.gtm.requests.get(i.work ?? 0).catch(() => null)))).flatMap((r) => (r && (r.status === "done" || r.status === "failed") ? [`${r.createdAt.slice(0, 10)}: ${r.response.slice(0, 600)}`] : []));
      const ask = roundAsk({
        space: d.space, goal: g.at, wants: g.says, target: targetWords(h), soFar: progressWords(h),
        money: `${money(h.left)} left of ${money(h.spend)}, with ${money(h.spent)} spent and ${money(h.held)} set aside, this round's ${money(ROUND_MOST)} in it.`,
        until: fullDay(h.until), rules: h.rules, before: rounds,
        may: h.may.map((act) => ({ act, says: mayWords(act, packs) })),
        open: h.items.filter((i) => i.holds > 0 && i.act !== ROUND || i.state === "approved").map((i) => `${mayWords(i.act, packs)}, asked by ${i.by}`),
      });
      return send(d, ask, `Work on the goal: ${g.says}`);
    },
  },
};

// ---- while Tract runs

// Tract itself, asking for the next round: it has no more say than any agent does.
const TRACT: Speaker = { key: "tract", who: { name: "Tract", is: "agent" }, publicKey: "", reads: null, speaks: null, people: null };
export interface RoundTick {
  product: string;
  goal: Address;
  did: "round" | "carried on" | "waits";
  says: string;
}
// One pass over every goal that's handed over: what was asked for and left without an agent is started, and
// a goal nobody has worked on today gets its round. One thing at a time for each goal.
export const roundsOnce = async (gtm: Gtm, env: Env, runner: AgentRunner, now = Date.now()): Promise<RoundTick[]> => {
  const out: RoundTick[] = [];
  for (const { id: product } of await gtm.truth.list()) {
    if (!(await takeLease(gtm, product, "goals", now))) continue;
    try {
      const goals = (await readThinking(gtm, product)).goals.filter((g) => !g.away);
      for (const h of (await readHanded(gtm, product, goals, localDay(now), now)).values()) {
        if (h.is !== "going") continue;
        const works = (await Promise.all(h.items.flatMap((i) => (i.work !== null && i.holds > 0 ? [gtm.requests.get(i.work).catch(() => null)] : [])))).flatMap((r) => r ?? []);
        if (works.some((r) => r.status === "running")) continue;
        const open = works.find((r) => r.status === "open");
        if (open) {
          await runner.run(open, await gtm.truth.repoOf(product));
          out.push({ product, goal: h.goal, did: "carried on", says: open.asked });
          continue;
        }
        const change = h.items.find((i) => i.change !== null && i.holds > 0);
        const c = change?.change ? await gtm.changes.get(change.change).catch(() => null) : null;
        if (c?.status === "running") continue;
        if (c?.status === "proposed" && (!runner.only || runner.only.includes("change"))) {
          await gtm.changes.start(c.id, runner);
          out.push({ product, goal: h.goal, did: "carried on", says: c.title });
          continue;
        }
        if (h.items.some((i) => i.act === ROUND && localDay(atMs(i.at)) === localDay(now))) continue;
        const [r] = await env.say([{ id: newId(), space: product, is: "want", act: ROUND, on: h.goal }], TRACT);
        // It waits when a limit is in the way, and one that waits is taken back: the goal itself says why.
        if (r?.was === "waiting") await env.say([{ id: newId(), space: product, is: "unsay", of: r.at }], TRACT);
        out.push({ product, goal: h.goal, did: r?.was === "done" ? "round" : "waits", says: r && "says" in r ? (r.says ?? "") : "" });
      }
    } catch {
      // A product whose repo moved or whose file won't read is skipped; the next pass tries again.
    } finally {
      await dropLease(gtm, product, "goals").catch(() => undefined);
    }
  }
  return out;
};
export const ROUND_TICK_MS = 5 * 60_000;
export const startRounds = (gtm: Gtm, env: Env, runner: AgentRunner, onTick?: (t: RoundTick[]) => void): (() => void) => {
  let busy = false;
  const pass = () => {
    if (busy) return;
    busy = true;
    roundsOnce(gtm, env, runner)
      .then((t) => onTick?.(t))
      // The store was out of reach for this pass: the next one tries again.
      .catch(() => undefined)
      .finally(() => (busy = false));
  };
  pass();
  const timer = setInterval(pass, ROUND_TICK_MS);
  timer.unref();
  return () => clearInterval(timer);
};
