// The kinds of thing in a product, each worked out from Tract's own contexts. One entry here makes a
// kind readable, findable, watchable and speakable in every client at once: that's all there is to it.

import { LIVE } from "./flowstore.ts";
import type { Gtm } from "../app.ts";
import { addDays, shortDay } from "../core/dates.ts";
import { agentWork } from "../core/decide.ts";
import { askOn, changeWords, firstDays, plainChange, type Answer, type Happened, type OnDay, type ShiftSeen, type Told } from "../core/record.ts";
import { money } from "../core/ideas.ts";
import { readThinking } from "./ideas.ts";
import { sortOf } from "../core/signals.ts";
import type { Asset, GateItem } from "../core/types.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import { digestOf } from "../protocol/sign.ts";
import { oneLine, plainText } from "../protocol/words.ts";
import { webLink } from "../core/ref.ts";
import type { Address, Can, Link, Look, Plan, Series, State, Thing, Tone, Value } from "../protocol/types.ts";
import { actOf, canDo } from "./acts.ts";
import { answersCopy, approvalsFor, finish, whoFor, type Approval } from "./approvals.ts";
import { prefill } from "./coveracts.ts";
import { CAPABILITIES } from "./capabilities.ts";
import { AUTHORITY, RECEIPT } from "./authority.ts";
import { CARDS } from "./cards.ts";
import { CHECKS, PEOPLE as PERSONS } from "./peoplekinds.ts";
import { EVIDENCE, exploring, GOALS, IDEAS } from "./ideakinds.ts";
import { SIGNALS } from "./signals.ts";
import { ITEMS, SOURCES } from "./brought.ts";
import { LIVES } from "./live.ts";
import { FLOWS, STEPS } from "./flows.ts";
import { WORKED } from "./growth.ts";
import { FORKS } from "./forks.ts";
import { PLAYS } from "./carry.ts";
import { FOUND } from "./found.ts";
import { LINEUP } from "./across.ts";
import { PRODUCT_PART } from "./onpart.ts";
import { CAPTAIN } from "./captain.ts";
import { CODER, PICTURE } from "./picture.ts";
import { PART } from "./part.ts";
import { BUSINESS, VIEW } from "./business.ts";
import { AROUND, BET, HYPOTHESIS, QUESTION } from "./intent.ts";
import { nextKind } from "./next.ts";
import { seesSaid, toPost, WAKES } from "./wakes.ts";
import { namedBranches } from "./named.ts";
import { APPROACHES, MONEY, OFFERS } from "./panekinds.ts";
import { ACCESS } from "./access.ts";
import { standsKind } from "./stands.ts";
import { wholeKind } from "./whole.ts";
import { SURFACES, WORKSPACES } from "./workspaces.ts";
import { SHARES } from "./portfolio.ts";
import { RESEARCH } from "./research.ts";
import { WORK_KIND } from "./workkind.ts";
import { lessonsFor } from "./lessons.ts";
import { OWN_KINDS } from "./records.ts";
import { pathOfPage, allows, noAddresses, saidAt, type GrantedPack, type Kept, type Said, type Settled, type Speaker } from "./said.ts";
import { paymentWords } from "./receiptsread.ts";

export type Draft = Omit<Thing, "version">;
export interface Ctx {
  gtm: Gtm;
  said: Said;
  from: Speaker;
  product: string;
  // The day it's read on, when that isn't today's.
  today?: string;
  // Whether an agent that can be a product's captain is on this computer.
  leads?: boolean;
  // Read once per look, however many kinds ask.
  happened(pages?: string): Promise<Happened>;
  // Shared by every product read in one look, then gone, so never stale.
  memo: Map<string, Promise<unknown>>;
}
export interface Kind {
  id: string;
  // What several are called, and one.
  many: string;
  one: string;
  says: string;
  // `q`: what the reader asked for, for a kind that only fetches what it needs (`narrows`).
  list(c: Ctx, q?: Pick<Look, "where">): Promise<Draft[]>;
  narrows?: true;
  // What a look can go by that isn't in the thing itself.
  field?: (d: Draft, f: string) => string | number | null;
  // What these come to together, in a line, when a count says too little.
  tells?(c: Ctx, of: Draft[]): Promise<string>;
  // What's left off when many are sent at once; one looked at alone has it all.
  light?: (d: Draft) => Draft;
  // Listed only when it's asked for by its kind, not beside everything else.
  asked?: true;
  // Read across every business at once, when what it says can't be added up one business at a time.
  across?(cs: Ctx[], q?: Pick<Look, "where">): Promise<Draft[]>;
  // About everything here and no one business, so it's read even before there is one.
  top?(c: Ctx): Promise<Draft[]>;
  // Only when one can be read that isn't in the list.
  get?(c: Ctx, id: string): Promise<Draft | null>;
  // Kinds shown in one of these, when it's looked at on its own.
  inside?(c: Ctx, id: string): Promise<{ kind: string; things: Draft[] }[]>;
}

export const many = (n: number): string => (Math.abs(n) >= 10 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const plural = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const sourceWord = (s: string) => (s === "Google search" ? "Google search" : s);
const link = (as: string, product: string, kind: string, id: string, name: string): Link => ({ as, to: addressOf(product, kind, id), name: clip(name, 120) });

// "/events/*" is "Events"; a page is called by its path, which is what it's called on the web.
export const partName = (about: string): string => {
  const words = /^\/([^/*]+)\/\*$/.exec(about.split(",").pop() ?? "")?.[1]?.replace(/[-_]/g, " ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : about === "/" ? "Home page" : about;
};

export const ANSWERS: Record<Answer, State> = {
  worked: { id: "worked", label: "Worked", tone: "good" },
  seen: { id: "seen", label: "Seen more, hardly anyone came", tone: "quiet" },
  hurt: { id: "hurt", label: "Went down after", tone: "bad" },
  waiting: { id: "waiting", label: "Too early to say", tone: "wait" },
  none: { id: "none", label: "No clear difference", tone: "quiet" },
};
const LATER: State = { id: "late", label: "Written down late, so not judged", tone: "quiet" };
const UNKNOWN: State = { id: "unknown", label: "Can't tell", tone: "quiet" };

// ---- breaks

const breakId = (s: ShiftSeen) => `${s.day} ${s.source} ${s.metric}`;
const breakTone = (s: Pick<ShiftSeen, "before" | "after">): Tone => (s.after < s.before ? "bad" : "good");
export const breakName = (s: ShiftSeen): string => `${sourceWord(s.source)} ${s.metric} ${changeWords(s.before, s.after)} on ${shortDay(s.day)}`;
export const breakSays = (s: ShiftSeen): string => `${breakName(s)}: about ${many(s.before)} a day before, about ${many(s.after)} in the first ${firstDays(s) === 1 ? "day" : `${firstDays(s)} days`}.`;
// The numbers a break was seen in, a day at a time, with whose they are and how far they've been read, and
// where each part that moved is on the web. Nothing here is a reason: it's what there is to look at.
const rowsBehind = (h: Happened, s: ShiftSeen): string[] => {
  const line = h.lines.find((l) => l.source === s.source && l.metric === s.metric);
  const days = line?.days.filter((d) => d.day >= addDays(s.day, -7) && d.day <= addDays(s.day, 6)) ?? [];
  const web = /^[^\s/]+\.[^\s/]+$/.test(s.site);
  return [
    ...(days.length ? [`Day by day, ${s.metric} from ${sourceWord(s.source)} for ${s.site}, the last day read ${shortDay((line?.days.at(-1) as { day: string }).day)}:\n${days.map((d) => `${shortDay(d.day)} · ${d.value === null ? "not read" : many(d.value)}${d.day === s.day ? "  (the day it changed)" : ""}`).join("\n")}`] : []),
    ...(s.where.length ? [`By part of the site, a day before and after:\n${s.where.map((w) => `${web && w.about.startsWith("/") ? `https://${s.site}${w.about}` : partName(w.about)} · ${many(w.before)} to ${many(w.after)}`).join("\n")}`] : []),
  ];
};
const breakThing = (c: Ctx, h: Happened, s: ShiftSeen): Draft => {
  const same = s.elsewhere.filter((e) => (s.after < s.before ? e.times <= 0.6 : e.times >= 1.6));
  const flat = s.elsewhere.filter((e) => e.times > 0.6 && e.times < 1.6);
  const repair = s.after < s.before ? s.since[0] : undefined;
  return {
    at: addressOf(c.product, "break", breakId(s)),
    kind: "break",
    name: breakName(s),
    says: `About ${many(s.before)} a day before, about ${many(s.after)} in the first ${firstDays(s) === 1 ? "day" : `${firstDays(s)} days`}.`,
    day: s.day,
    state: { id: s.after < s.before ? "fell" : "rose", label: s.after < s.before ? "Fell" : "Rose", tone: breakTone(s) },
    more: [
      ...(s.where.length ? [`Mostly in ${s.where.slice(0, 3).map((w) => `${partName(w.about)} (${many(w.before)} to ${many(w.after)} a day)`).join(", ")}.`] : []),
      ...(c.from.reads !== null || !s.elsewhere.length ? [] : same.length ? [`${same.map((e) => e.site).join(" and ")} did the same, so it may not be about this product.`] : flat.length ? [`${flat.map((e) => e.site).join(" and ")} didn't, so it isn't something that hit everyone.`] : []),
      ...(s.near[0] ? [`Just before it: ${s.near.slice(0, 3).map((x) => `${clip(plainChange(x.says), 90)} (${shortDay(x.day)})`).join("; ")}. Being close in time doesn't make it the cause.`] : []),
      ...(repair ? [`Done about it: ${clip(plainChange(repair.says), 120)} (${shortDay(repair.day)}).${askOn(repair.day) > h.today ? ` Whether that helped can be told from ${shortDay(askOn(repair.day))}.` : ""}`] : []),
      ...rowsBehind(h, s),
    ],
    values: [
      { id: "before", label: "Before", value: s.before, unit: `${s.metric} a day`, over: { from: addDays(s.day, -14), to: addDays(s.day, -1), how: "median" } },
      { id: "after", label: "After", value: s.after, unit: `${s.metric} a day`, over: { from: s.day, to: addDays(s.day, firstDays(s) - 1), how: "median" }, tone: breakTone(s) },
    ],
    links: [...s.where.map((w) => link("where", c.product, "page", w.about, partName(w.about))), ...s.near.slice(0, 3).map((x) => link("just before", c.product, "change", x.id, plainChange(x.says))), ...(s.after < s.before ? s.since.slice(0, 3).map((x) => link("done about it", c.product, "change", x.id, plainChange(x.says))) : [])],
  };
};

// ---- changes

const LATE = "It was written down after its numbers could be seen, so it isn't judged.";
const changeThing = (c: Ctx, h: Happened, t: Told): Draft => {
  const lead = t.under ? h.history.find((x) => x.id === t.under) : undefined;
  const a = t.answer === "none" && t.late ? LATER : t.answer === "none" && !t.judged ? UNKNOWN : ANSWERS[t.answer];
  return {
    at: addressOf(c.product, "change", t.id),
    kind: "change",
    name: clip(plainChange(t.says), 140),
    says: t.answer === "waiting" && t.ask ? `${a.label}. Ask again on ${shortDay(t.ask)}.` : `${a.label}${t.got ? `: ${t.got}` : ""}.`,
    day: t.day,
    state: a,
    more: [...(t.because ? [t.because] : t.late ? [LATE] : []), ...(lead ? [`It shares its answer with “${clip(plainChange(lead.says), 90)}”: the same pages, too close together to tell apart.`] : [])],
    values: t.moved.flatMap((m): Value[] => [
      { id: `${m.metric} before`, label: `${m.metric} before`, value: m.before, unit: "a day", ...(m.over ? { over: { from: m.over.before[0], to: m.over.before[1], how: "mean" as const } } : {}) },
      { id: `${m.metric} after`, label: `${m.metric} after`, value: m.after, unit: "a day", ...(m.over ? { over: { from: m.over.after[0], to: m.over.after[1], how: "mean" as const } } : {}) },
    ]),
    links: [...t.about.map((p) => link("changed", c.product, "page", p, partName(p))), ...(lead ? [link("answered with", c.product, "change", lead.id, plainChange(lead.says))] : [])],
  };
};

// ---- pages, and parts of the site made of many

// A line and the number that sums it up go by one name, so a client can put them together.
const lineName = (source: string, metric: string) => `${source === "Google search" ? "Search" : source} ${metric}`;
// A number a pack brought keeps the pack's name for it, however it's worked out here.
type Named = (source: string, metric: string) => string;
const namedBy = (granted: GrantedPack[]): Named => (source, metric) => granted.find((g) => g.judge && g.pack.name === source)?.pack.metrics?.find((m) => m.many === metric)?.id ?? `${source} ${metric}`;
const seriesOf = (named: Named, source: string, metric: string, days: OnDay[], breaks: ShiftSeen[]): Series => ({
  metric: named(source, metric),
  label: lineName(source, metric),
  unit: metric,
  from: { name: source, is: "source" },
  good: "up",
  judged: true,
  through: days.at(-1)?.day ?? "",
  days: days.map((d) => [d.day, d.value]),
  breaks: breaks.filter((s) => s.source === source && s.metric === metric).map((s) => ({ day: s.day, before: s.before, after: s.after, days: firstDays(s), says: breakSays(s), tone: breakTone(s) })),
});
const pageThings = (c: Ctx, h: Happened, granted: GrantedPack[]): Draft[] => {
  const named = namedBy(granted);
  const by = new Map<string, { source: string; metric: string; since: string; before: number; now: number; pages: number; days: OnDay[] }[]>();
  for (const g of h.parts) for (const p of g.parts) by.set(p.about, [...(by.get(p.about) ?? []), { source: g.source, metric: g.metric, since: g.since, before: p.before, now: p.now, pages: p.pages, days: p.days ?? [] }]);
  return [...by].map(([about, ms]): Draft => {
    const m = ms.find((x) => x.metric === "views") ?? ms[0];
    const through = h.coverage.find((x) => x.source === m?.source && x.metric === m.metric)?.through ?? h.today;
    const r = m?.before ? m.now / m.before : null;
    const state: State = !m || r === null ? { id: "new", label: "New", tone: "good" } : r < 0.7 ? { id: "down", label: `Down ${Math.round((1 - r) * 100)}%`, tone: "bad" } : r > 1.4 ? { id: "up", label: r > 10 ? "Mostly new" : `Up ${Math.round((r - 1) * 100)}%`, tone: "good" } : { id: "steady", label: "Steady", tone: "quiet" };
    return {
      at: addressOf(c.product, "page", about),
      kind: "page",
      name: partName(about),
      says: m ? `${many(m.now)} ${m.now === 1 ? m.metric.replace(/s$/, "") : m.metric} a day since ${shortDay(m.since)}${m.before ? `, ${many(m.before)} before` : ", and nobody saw it before"}.` : "Nobody has read it yet.",
      state,
      ...(m && m.pages > 1 ? { more: [`${plural(m.pages, "page")} in it.`] } : {}),
      values: ms.flatMap((x): Value[] => [
        { id: x.metric, label: `${x.metric} now`, value: x.now, unit: "a day", over: { from: x.since, to: through, how: "mean" } },
        { id: `${x.metric} before`, label: `${x.metric} before`, value: x.before, unit: "a day", over: { from: addDays(x.since, -14), to: addDays(x.since, -1), how: "mean" } },
      ]),
      series: ms.filter((x) => x.days.length).map((x) => seriesOf(named, x.source, x.metric, x.days, [])),
      can: [canDo("work"), canDo("code")],
    };
  });
};

// ---- the product itself

const recent = (h: Happened): ShiftSeen | undefined => h.shifts.find((s) => s.day >= addDays(h.today, -21));
// Numbers someone filed that nobody has trusted to judge with: drawn, named by who filed them, and nothing more.
// Ones a person trusted are the record's to draw, unless it has no site to put them on. Ones filed page by page
// are added up, but only what can be: times something happened, never people (one person reads two pages) or an average.
const ADDS = /\b(visits|(page )?views|sessions|clicks|errors|orders|signups)$/i;
const unjudged = (said: Kept[], granted: GrantedPack[], since: string, drawn: Happened["lines"]): Series[] => {
  const by = new Map<string, { s: Series; on: Map<string, number> }>();
  const paged = new Map<string, { k: Kept; metric: string; on: Map<string, Map<string, number>> }>();
  for (const k of [...said].reverse()) {
    if (k.s.is !== "saw") continue;
    for (const n of k.s.numbers ?? []) {
      if (n.day < since) continue;
      if (n.about) {
        if (!ADDS.test(n.metric.split("/").at(-1)?.replace(/[-_]/g, " ") ?? "")) continue;
        const id = `${k.key} ${n.metric}`;
        const had = paged.get(id) ?? { k, metric: n.metric, on: new Map<string, Map<string, number>>() };
        const day = had.on.get(n.day) ?? new Map<string, number>();
        had.on.set(n.day, day.set(n.about, n.value));
        paged.set(id, had);
        continue;
      }
      const g = granted.find((x) => x.pack.metrics?.some((y) => y.id === n.metric));
      const m = g?.pack.metrics?.find((y) => y.id === n.metric);
      if (g?.judge && g.key === k.key && drawn.some((l) => l.source === g.pack.name && l.metric === m?.many)) continue;
      const id = `${k.key} ${n.metric}`;
      const had = by.get(id) ?? { on: new Map<string, number>(), s: { metric: n.metric, label: m ? `${g?.pack.name ?? ""} ${m.many}` : n.metric, unit: m?.many ?? n.metric, from: { name: k.by.name, is: k.by.is }, good: m?.good ?? "neither", judged: false, through: n.day, days: [], breaks: [] } satisfies Series };
      had.on.set(n.day, n.value);
      by.set(id, had);
    }
  }
  for (const [id, { k, metric, on }] of paged) {
    const what = metric.split("/").at(-1)?.replace(/[-_]/g, " ") ?? metric;
    if (by.has(id) || drawn.some((l) => l.metric === what)) continue;
    by.set(id, { s: { metric, label: `${what}, its pages added up`, unit: what, from: { name: k.by.name, is: k.by.is }, good: "neither", judged: false, through: "", days: [], breaks: [] }, on: new Map([...on].map(([day, v]) => [day, [...v.values()].reduce((a, b) => a + b, 0)])) });
  }
  return [...by.values()].map(({ s, on }) => {
    const days = [...on.keys()].sort();
    const out: Series["days"] = [];
    for (let d = days[0] ?? "9999"; d <= (days.at(-1) ?? ""); d = addDays(d, 1)) out.push([d, on.get(d) ?? null]);
    return { ...s, through: days.at(-1) ?? "", days: out };
  });
};
const lately = (days: OnDay[]): { mean: number; from: string; to: string } | null => {
  const w = days.filter((d): d is { day: string; value: number } => d.value !== null).slice(-7);
  const [first, last] = [w[0], w.at(-1)];
  return first && last ? { mean: w.reduce((n, d) => n + d.value, 0) / w.length, from: first.day, to: last.day } : null;
};
// What agents' work on it cost beside what it earned, over the same 30 days. Neither when there's neither.
const moneyValues = async (c: Ctx, today: string): Promise<Value[]> => {
  const from = addDays(today, -29);
  const [ours, theirs, came] = await Promise.all([c.gtm.budget.spentOn(c.product, from), c.gtm.activity.cost(c.product, from), c.gtm.outcomes.list(c.product, { since: from })]);
  const earned = new Map<string, number>();
  for (const o of came) if (o.currency) earned.set(o.currency, (earned.get(o.currency) ?? 0) + o.value);
  const spent = ours + theirs;
  if (!spent && !earned.size) return [];
  const over = { from, to: today, how: "sum" as const };
  const cents = (n: number) => Math.round(n * 100) / 100;
  return [
    { id: "spent", label: "Spent on agents", value: cents(spent), unit: "$", over },
    ...(earned.size ? [...earned] : [["USD", 0] as const]).map(([cur, n]): Value => ({ id: `earned ${cur}`, label: "Earned", value: cents(n), unit: cur === "USD" ? "$" : cur, over })),
  ];
};
export const productThing = async (c: Ctx, at: Address, page?: string): Promise<Draft> => {
  const [h, known, said, granted, idea] = await Promise.all([c.happened(page), c.gtm.truth.list(), c.said.list(c.product, { is: ["saw"], numbers: true }), c.said.packs(), page ? null : exploring(c)]);
  const name = page ? partName(page) : (known.find((p) => p.id === c.product)?.name ?? c.product);
  const s = recent(h);
  const main = h.lines.find((l) => l.source === "Google search" && l.metric === "views") ?? h.lines[0];
  const now = main ? lately(main.days) : null;
  const top = h.worked[0];
  const rate = main && now ? `${many(now.mean)} ${main.metric} a day in the week to ${shortDay(now.to)}.` : "";
  // Nothing to read yet, and something being worked out: that's how it's doing.
  const early = !s && !now ? idea : null;
  // What's missing is said under it, not as how it's doing.
  const says = early ? early.says : s ? breakSays(s) : rate ? `Steady: ${rate}` : "No numbers yet.";
  return {
    at,
    kind: page ? "page" : "product",
    name,
    says,
    state: early ? early.state : s ? { id: s.after < s.before ? "fell" : "rose", label: s.after < s.before ? "Fell" : "Rose", tone: breakTone(s) } : now ? { id: "steady", label: "Steady", tone: "quiet" } : { id: "unread", label: "Not being read", tone: "wait" },
    more: early ? [] : [
      ...(s && rate ? [rate] : []),
      ...(s ? (breakThing(c, h, s).more ?? []) : []),
      ...(top ? [`What worked most lately: ${clip(plainChange(top.says), 100)} (${shortDay(top.day)})${top.effects.find((e) => e.got)?.got ? `, ${top.effects.find((e) => e.got)?.got ?? ""}` : ""}.`] : []),
      h.history.length ? `${plural(h.history.length, "change")} in 60 days. ${h.judged ? `${h.judged} could be judged, and ${h.unclear} of those made no clear difference.` : "None of them could be judged."}` : "Nothing was done to it in 60 days.",
      ...h.blind,
    ],
    values: [...h.lines.flatMap((l): Value[] => {
      const v = lately(l.days);
      return v ? [{ id: l.source === main?.source ? l.metric : `${l.source} ${l.metric}`, label: lineName(l.source, l.metric), value: Math.round(v.mean * 10) / 10, unit: "a day", over: { from: v.from, to: v.to, how: "mean" } }] : [];
    }), ...(page ? [] : await moneyValues(c, h.today))],
    series: [...h.lines.filter((l) => l.days.length).map((l) => seriesOf(namedBy(granted), l.source, l.metric, l.days, h.shifts)), ...(page ? [] : unjudged(said, granted, addDays(h.today, -60), h.lines))],
    can: [canDo("work"), canDo("code"), ...(page ? [] : [canDo("goal"), canDo("draw"), canDo("describe"), canDo("branch"), canDo("result"), canDo("rule")]), ...packActs(granted)],
  };
};
// `on`: the kind of record they're done to; left out, the ones done to a product.
export const packActs = (granted: GrantedPack[], on?: string): Can[] => granted.flatMap((g) => (g.pack.acts ?? []).filter((a) => a.on === on).map((a): Can => ({ act: a.id, label: a.label, ...(a.input ? { input: a.input } : {}), needs: "yes", then: `${a.then} ${g.pack.name} does it.`, undo: a.undo })));

// ---- what waits for a person

// What a yes to something Tract already had waiting does, and a no. Anything not here is finished in
// the app or outside: those kinds aren't open to every client yet, and README.md says which.
export interface Settle {
  act: string;
  yes(): Promise<string>;
  no: (() => Promise<string>) | null;
  undo: string | null;
  shows?: string;
}
const settleOf = async (c: Ctx, t: GateItem, run: RunPort): Promise<Settle | null> => {
  const { gtm, product } = c;
  const work = agentWork(t);
  if (work && "run" in work) return { act: "keep", undo: "History can put it back.", yes: async () => (await gtm.keepRun(product, work.run), "Kept."), no: async () => (await gtm.undoRun(product, work.run), "Undone.") };
  const ids = t.ref?.proposals ?? (t.ref?.proposal ? [t.ref.proposal] : []);
  if (ids.length) {
    const all = (yes: boolean) => async () => {
      for (const id of ids) await gtm.truth.decide(id, yes ? "accepted" : "rejected");
      return yes ? "Accepted." : "Rejected. Whoever suggested it can see that.";
    };
    return { act: "accept", undo: "Suggest it back the way it was.", yes: all(true), no: all(false) };
  }
  if (t.kind === "change" && t.ref?.change !== undefined) {
    const id = t.ref.change;
    const ch = await gtm.changes.get(id);
    if (ch.status !== "proposed" && ch.status !== "failed") return null;
    return { act: "code", undo: "Nothing is merged: close the pull request.", shows: `${ch.title}\n\n${ch.change}\n\nWhy: ${ch.why}`, yes: async () => (await gtm.changes.start(id, run.runner()), "Started. It ends in a pull request, and merging that is yours."), no: async () => (await gtm.changes.dismiss(id), "Set aside.") };
  }
  if (t.kind === "fact" && t.ref?.claim) {
    const id = t.ref.claim;
    return { act: "confirm", undo: "Drop the fact, or change its words.", yes: async () => (await gtm.confirmClaim(product, id), "Confirmed."), no: null };
  }
  if (t.kind === "copy" && t.ref?.asset) {
    const a = (await gtm.assets.list(product)).find((x) => x.id === t.ref?.asset);
    if (!a || a.items.length) return null;
    const words = a.suggested && !a.suggested.stale ? { ...(a.suggested.shown ?? a.suggested), took: true } : a.approved ? null : { ...a.shown, took: false };
    if (!words) return null;
    // A yes that would be refused isn't offered: what's missing is said on the item instead.
    if (!words.took && (await blockedOn(c, a.id)).length) return null;
    const one = a.replies.length || a.to ? `This covers this one ${a.kind === "email" ? "email" : "reply"}, to ${await whoFor(c, a)}.` : "";
    return {
      act: words.took ? "use" : "approve",
      undo: "Change the words: that takes the yes back.",
      shows: [one, words.title, words.body].filter((x) => x.trim()).join("\n\n"),
      yes: async () => {
        if (words.took) {
          await gtm.assets.decide(product, a.id, true);
          const left = await blockedOn(c, a.id);
          return left.length ? `These are the words now. Not approved yet: ${left.join("; ")}.` : "These are the words now. Approving them is the next yes; sending stays yours.";
        }
        await gtm.assets.approve(product, a.id, a.hash, undefined, a.reads);
        return "Approved. Sending it is still yours.";
      },
      no: words.took ? async () => (await gtm.assets.decide(product, a.id, false), "Not used.") : null,
    };
  }
  return null;
};
// What holds a piece of copy back from being approved, in the check's own words.
const blockedOn = async (c: Ctx, asset: string): Promise<string[]> => {
  const a = (await c.gtm.assets.list(c.product)).find((x) => x.id === asset);
  return a && !a.approved ? (await c.gtm.assets.verdict(c.product, a)).blocking.map((b) => b.value) : [];
};

// Words only suggested so far are what there is to read: until somebody takes them, there are no others.
const wordsIn = (a: Asset): { title: string; body: string } => (a.shown.title.trim() || a.shown.body.trim() || !a.suggested ? a.shown : (a.suggested.shown ?? a.suggested));
// A draft is told apart by who it's to and how it starts, never by the id it's filed under.
const draftName = async (c: Ctx, a: Asset): Promise<string> => {
  const words = wordsIn(a);
  if (words.title.trim()) return words.title.trim();
  const first = clip(words.body.trim().split("\n")[0] ?? "", 80);
  if (!a.to && !a.replies.length) return first || "Nothing written yet";
  const who = await whoFor(c, a);
  return clip(`To ${who.split(/ (?:at|on) /)[0] ?? who}${first ? `: ${first}` : ""}`, 110);
};

export interface RunPort {
  runner(): Parameters<Gtm["changes"]["start"]>[1];
}

// Items that name a person or quote one, and copy, which says who it goes to, stay with their own business (src/mcp/scope.ts).
const PEOPLE = new Set<GateItem["kind"]>(["find", "asked", "person", "copy"]);
const TONES: Partial<Record<GateItem["kind"], Tone>> = { alert: "bad" };
const tiesOf = (c: Ctx, t: GateItem): string[] => {
  const at = (kind: string, id: string | number) => addressOf(c.product, kind, String(id));
  const r = t.ref;
  return [
    ...(r?.asset ? [at("copy", r.asset)] : []),
    ...(r?.entity !== undefined ? [at("person", r.entity)] : []),
    ...[...(r?.signal !== undefined ? [r.signal] : []), ...(r?.signals ?? [])].map((n) => at("signal", `find-${n}`)),
  ];
};
const waitingThing = async (c: Ctx, t: GateItem, run: RunPort, approvals: Approval[]): Promise<{ thing: Draft; settle: Settle | null }> => {
  // Whatever had no yes or no of its own gets one, or what finishes it (./approvals.ts).
  const own = approvals.find((a) => a.item === t);
  const { settle, can } = own ? { settle: own.settle, can: [] } : await finish(c, t, run, await settleOf(c, t, run), approvals, (x) => settleOf(c, x, run));
  const at = addressOf(c.product, "waiting", t.id);
  const held = t.ref?.asset && !settle ? await blockedOn(c, t.ref.asset) : [];
  if (held.some((h) => h.includes("write the prediction first"))) can.push(canDo("predict"));
  const lines = [...held.map((h) => `Not ready to approve: ${h}.`), ...(t.diff ?? []).map((d) => `${d.label}: ${d.was ? `“${d.was}” becomes ` : ""}“${d.now}”`), ...(t.code ?? []).map((x) => `${x.path}, line ${x.from}:\n${x.lines.join("\n")}`)];
  const shows = plainText([t.title, t.sub, ...lines, settle?.shows].filter(Boolean).join("\n\n"));
  const plan: Plan | null = settle ? { want: at, by: { name: "Tract", is: "source" }, act: settle.act, on: at, input: {}, shows, undo: settle.undo } : null;
  return {
    settle,
    thing: {
      at,
      kind: "waiting",
      name: t.title,
      says: t.sub || t.title,
      state: { id: settle ? "yes-or-no" : "open", label: settle ? (settle.no ? "Yes or no" : settle.act === "confirm" ? "Yes, if it's true" : "Yes, when you're ready") : "Yours to finish", tone: TONES[t.kind] ?? "wait" },
      ...(lines.length || settle?.shows ? { more: [...lines, ...(settle?.shows ? [settle.shows] : [])] } : {}),
      ...(plan ? { waits: { plan, digest: await digestOf(plan) } } : {}),
      ...(can.length ? { can } : {}),
      // What it's about, so picking one narrows the other panes to it and not to nothing (./ties.ts).
      data: { ties: tiesOf(c, t) },
      ...(t.id === TO_ANSWER ? { links: (await waitingHere(c)).items.filter((x) => unanswered(x).length).map((x) => ({ as: "one of these", to: addressOf(c.product, "waiting", x.id), name: x.title })) } : {}),
      ...(t.ref?.url ? { open: { label: "Open the pull request", url: t.ref.url } } : {}),
    },
  };
};
// What waits, and the approvals the old list never held: a template, a first message, a batch of replies.
const waitingHere = async (c: Ctx): Promise<{ items: GateItem[]; approvals: Approval[] }> => {
  const own = allows(c.from.people, c.product);
  const [items, approvals, flowing] = await Promise.all([c.gtm.waiting(c.product), own ? approvalsFor(c) : [], c.gtm.flows.items(c.product)]);
  // Somebody a flow has already taken isn't asked about twice: the flow drafts for them, and once posted there's nothing to draft.
  const taken = new Set(flowing.map((i) => i.signal));
  // Likewise whoever wrote back to a flow that's still on them: its own next box asks.
  const held = new Set(flowing.flatMap((i) => (LIVE.includes(i.state) && typeof i.walker.facts.who === "string" ? [`${i.walker.facts.who} is waiting on you`] : [])));
  // One an item already points at is answered there.
  const pointed = new Set(items.flatMap((t) => (answersCopy(t) && t.ref?.asset ? [t.ref.asset] : [])));
  return { items: [...items.filter((t) => (own || !PEOPLE.has(t.kind)) && !(t.kind === "find" && taken.has(t.id)) && !(t.kind === "person" && held.has(t.title))), ...approvals.filter((a) => !a.covers.some((id) => pointed.has(id))).map((a) => a.item)], approvals };
};
// Everyone who could get an answer nobody has drafted yet is one yes, however many things they asked
// about. Each group keeps its own address, where it can be set aside or built. Bigger than one agent
// can do well is left for the next yes.
export const TO_ANSWER = "finds-to-answer";
const MOST_REPLIES = 50;
const unanswered = (t: GateItem): number[] => {
  if (t.kind !== "find" || t.ref?.change !== undefined) return [];
  if (t.ref?.asset) return t.ref.undrafted ?? [];
  return t.ref?.signals ?? (t.ref?.signal === undefined ? [] : [t.ref.signal]);
};
export const oneYes = (items: GateItem[]): GateItem[] => {
  const open = items.filter((t) => unanswered(t).length);
  // One group or one person nobody has drafted for is already one yes.
  if (!open.length || (open.length === 1 && !open[0]?.ref?.asset)) return items;
  const ids = [...new Set(open.flatMap(unanswered))];
  const now = ids.slice(0, MOST_REPLIES);
  const about = open.flatMap((t) => (t.ref?.signals && t.ref.theme ? [`${t.ref.theme.replace(/[-_]+/g, " ").trim()} (${unanswered(t).length})`] : []));
  const sub = [about.length ? `About ${about.slice(0, 4).join(", ")}${about.length > 4 ? ` and ${about.length - 4} more` : ""}.` : "", ids.length > now.length ? `This does the first ${now.length}.` : ""].filter(Boolean).join(" ");
  const onFile = new Set(open.flatMap((t) => t.ref?.listed ?? []));
  const listed = ids.filter((id) => onFile.has(id));
  const asked = ids.length - listed.length;
  const spoke = asked === 1 ? "1 more person said something you could answer" : `${asked} people said something you could answer`;
  const title = !listed.length ? spoke : !asked ? `${listed.length} on file you could write to` : `${spoke}, and ${listed.length} more ${listed.length === 1 ? "is" : "are"} on file`;
  const one: GateItem = { id: TO_ANSWER, kind: "find", title, sub, ref: { signals: now, ...(listed.length ? { listed: now.filter((id) => onFile.has(id)) } : {}) } };
  // A group with some replies drafted stays too: those wait for their own yes.
  return items.flatMap((t) => [...(t === open[0] ? [one] : []), ...(unanswered(t).length && !t.ref?.asset ? [] : [t])]);
};
export const waitingItem = async (c: Ctx, id: string, run: RunPort) => {
  const { items, approvals } = await waitingHere(c);
  const t = (id === TO_ANSWER ? oneYes(items) : items).find((x) => x.id === id);
  return t ? waitingThing(c, t, run, approvals) : null;
};

// ---- what was said

export const planOf = (space: string, k: Kept, granted: GrantedPack[]): Plan | null => {
  if (k.s.is !== "want") return null;
  const { act, on, input = {}, why } = k.s;
  const own = actOf(act);
  const pack = granted.flatMap((g) => (g.pack.acts ?? []).map((a) => ({ g, a }))).find((x) => x.a.id === act);
  const { for: goal, spends } = k.s;
  const does = own ? own.shows(input, k.by, granted, space, on) : pack ? `${pack.a.label}\n\n${pack.a.then}\n\n${pack.g.pack.name} does it, outside Tract.${pack.a.on && on ? `\n\nTo: ${partsOfAddress(on).id}` : ""}${Object.keys(input).length ? `\n\nWith: ${JSON.stringify(input, null, 2)}` : ""}` : `${act}\n\nThe pack that did this is gone, so it can only be said no to.`;
  const shows = [does, ...(spends === undefined ? [] : [`It may spend up to ${money(spends)}. Whoever does it is trusted to stop there: Tract doesn't hold the money.`]), ...(why ? [`Why: ${oneLine(why)}`] : [])].join("\n\n");
  return { want: saidAt(space, k.seq), by: k.by, act, on: on ?? null, input, shows: plainText(shows), undo: own ? own.undo : (pack?.a.undo ?? null), ...(goal ? { for: goal } : {}), ...(spends === undefined ? {} : { spends }) };
};
const WANT: Record<Settled["state"] | "waiting", State> = {
  waiting: { id: "waiting", label: "Waiting for a yes", tone: "wait" },
  no: { id: "no", label: "Said no", tone: "quiet" },
  started: { id: "started", label: "Started", tone: "wait" },
  approved: { id: "approved", label: "Yes, not done yet", tone: "wait" },
  done: { id: "done", label: "Done", tone: "good" },
  failed: { id: "failed", label: "Failed", tone: "bad" },
};
const GONE: State = { id: "gone", label: "Yes, but what does it is gone", tone: "quiet" };
// Where a yes given ahead is read is where it's ended, with nothing to type.
const stopping = (k: Kept, became: Settled | undefined): Can[] => {
  if (k.s.is === "want" && k.s.act === "authorize" && became?.state === "done") return [{ ...canDo("revoke"), input: { type: "object", properties: { authority: { type: "integer", enum: [k.seq], default: k.seq } }, required: ["authority"], additionalProperties: false } }];
  if (k.s.is !== "want" || k.s.act !== "allow" || became?.state !== "done") return [];
  const act = k.s.input?.act;
  if (typeof act !== "string") return [];
  return [{ ...canDo("stop-allowing"), input: { type: "object", properties: { act: { type: "string", enum: [act], default: act } }, required: ["act"], additionalProperties: false } }];
};
// Enough to know what was read without a month of days.
const NUMBERS_TOLD = 6;
const PAYMENTS_TOLD = 10;
const saidWords = (k: Kept, granted: GrantedPack[]): string => {
  const s = k.s;
  switch (s.is) {
    case "saw":
      if (s.payments) return `${plural(s.payments.length, "payment")} read in ${s.from}, not confirmed: ${s.payments.slice(0, PAYMENTS_TOLD).map(paymentWords).join("; ")}${s.payments.length > PAYMENTS_TOLD ? "; and more" : ""}`;
      if (s.event) return s.event.says;
      if (s.record) return `${s.record.name ?? s.record.key}, read in ${s.from}: ${Object.entries(s.record.fields ?? {}).map(([id, v]) => `${id.replace(/_/g, " ")} ${v === null ? "not known after all" : typeof v === "boolean" ? (v ? "yes" : "no") : v}`).join(", ") || "its name"}${s.record.quote ? `. “${s.record.quote}”` : ""}`;
      return s.words ? `“${s.words.text}”` : `${plural(s.numbers?.length ?? 0, "number")} from ${s.from}: ${(s.numbers ?? []).slice(0, NUMBERS_TOLD).map((n) => `${n.metric}${n.about ? ` on ${pathOfPage(n.about) ?? n.about}` : ""} ${n.value} (${shortDay(n.day)})`).join(", ")}${(s.numbers?.length ?? 0) > NUMBERS_TOLD ? ", and more" : ""}`;
    case "did":
    case "think":
      return s.says;
    case "want":
      return (planOf(s.space, k, granted)?.shows ?? s.act).split("\n")[0] ?? s.act;
    case "answer":
      return `${s.yes ? "Yes" : "No"}${s.words ? `: ${s.words}` : ""}`;
    case "unsay":
      return "Took something back";
  }
};
const SAID_AS: Record<Kept["s"]["is"], string> = { saw: "Read by", did: "Done by", think: "Thought by", want: "Asked for by", answer: "Answered by", unsay: "Taken back by" };
export const saidThing = async (c: Pick<Ctx, "said" | "from">, k: Kept, granted: GrantedPack[], settled: Map<number, Settled>): Promise<Draft> => {
  const s = k.s;
  const became = settled.get(k.seq);
  const plan = s.is === "want" && !became ? planOf(s.space, k, granted) : null;
  const ref = s.is === "answer" ? s.to : s.is === "think" ? s.about : s.is === "did" ? s.for : s.is === "want" ? s.on : s.is === "unsay" ? s.of : undefined;
  const event = s.is === "saw" ? s.event : undefined;
  // Something that happened to a person is told only to whoever may see people in that product.
  const words = s.is === "saw" ? s.words : undefined;
  // A record's fields can be about a person, and only its kind knows which.
  const record = s.is === "saw" ? s.record : undefined;
  const hidden = Boolean(record || (s.is === "think" && s.fields) || words?.who || (s.is === "saw" && s.payments?.some((p) => p.who)) || (event && (event.who || event.facts?.said))) && !allows(c.from.people, s.space);
  const says = hidden ? (record ? `${oneLine(record.name ?? record.key)} was read` : s.is === "think" ? "A guess about a record" : "Something that happened to someone") : ((w) => (allows(c.from.people, s.space) ? w : noAddresses(w)))(plainText(saidWords(k, granted)));
  const can = stopping(k, became);
  return {
    ...(can.length ? { can } : {}),
    at: saidAt(s.space, k.seq),
    kind: s.is === "want" ? "want" : "said",
    ...(s.is === "saw" || s.is === "did" ? { standing: "observed" as const } : s.is === "think" ? { standing: "believed" as const } : {}),
    name: clip(says, 140),
    says: became?.says ? became.says : `${SAID_AS[s.is]} ${k.by.name}, ${shortDay(k.day)}.`,
    day: s.is === "did" ? s.day : k.day,
    by: k.by,
    ...(s.is === "want" ? { state: became?.state === "approved" && !granted.some((g) => g.pack.acts?.some((a) => a.id === s.act)) ? GONE : WANT[became?.state ?? "waiting"], asks: { act: s.act, on: s.on ?? null, input: s.input ?? {} } } : {}),
    ...(plan ? { more: [plan.shows], waits: { plan, digest: await digestOf(plan) } } : s.is === "want" ? { more: [planOf(s.space, k, granted)?.shows ?? ""] } : says.length > 140 ? { more: [says] } : {}),
    ...((url) => (url ? { open: { label: "Where it was said", url } } : {}))(words && !hidden ? webLink(words.url) : null),
    // Who said it and where, always beside the words.
    ...(words && !hidden && s.is === "saw" ? { more: [...(says.length > 140 ? [says] : []), `${words.who ? `Said by ${oneLine(words.who)}, read in` : "From"} ${oneLine(s.from)}.${words.note ? ` ${oneLine(words.note)}` : ""}`] } : {}),
    ...((url) => (url ? { open: { label: "Where it happened", url } } : {}))(event && !hidden && event.url ? webLink(event.url) : null),
    ...(event && !hidden ? { more: [...(says.length > 140 ? [says] : []), `${sortOf(event.sort).says}, from ${s.is === "saw" ? s.from : ""}.`] } : {}),
    ...(ref ? { links: [{ as: s.is === "answer" ? "answers" : s.is === "did" ? (s.failed ? "couldn't do" : "carries out") : s.is === "unsay" ? "takes back" : "about", to: ref, name: ref }] } : {}),
  };
};

// `open`: only what nobody has answered, so an old ask never falls off the end of a busy month.
const said = async (c: Ctx, is?: Kept["s"]["is"][], open = false): Promise<Draft[]> => {
  const ks = (await c.said.list(c.product, { ...(is ? { is } : {}), limit: 2000, open })).filter((k) => seesSaid(c.from.people, c.product, k));
  const [granted, settled] = await Promise.all([c.said.packs(), c.said.settledBy(ks.flatMap((k) => (k.s.is === "want" ? [k.seq] : [])))]);
  return Promise.all(ks.map((k) => saidThing(c, k, granted, settled)));
};

// What waits, each with the item it came from, for whoever shapes moves out of it (./next.ts).
export const waitingFacts = async (c: Ctx, run: RunPort): Promise<{ t: GateItem; thing: Draft }[]> => {
  const { items, approvals } = await waitingHere(c);
  return Promise.all(oneYes(items).map(async (t) => ({ t, thing: (await waitingThing(c, t, run, approvals)).thing })));
};
export const asksWaiting = async (c: Ctx): Promise<Draft[]> => (await said(c, ["want"], true)).filter((w) => w.state?.id === "waiting");
// An ask is told in a list by its first line, which names addresses, or names nothing: say what it's on.
const HAS_NAME = /\b([a-z0-9-]+)\/(goal|idea|version)\/[\w-]+(?<![-_])/g;
const byName = async (c: Ctx, wants: Draft[]): Promise<Draft[]> => {
  const reads = new Map<string, ReturnType<typeof readThinking>>();
  const of = async (at: string): Promise<string> => {
    const space = at.split("/")[0] ?? "";
    if (!allows(c.from.reads, space)) return "";
    if (!reads.has(space)) reads.set(space, readThinking(c.gtm, space));
    const t = await reads.get(space);
    return t?.goals.find((g) => g.at === at)?.says ?? t?.ideas.find((i) => i.at === at || i.tried === at)?.name ?? "";
  };
  return Promise.all(wants.map(async (w) => {
    let name = w.name;
    for (const [at] of name.matchAll(HAS_NAME)) {
      const said = await of(at);
      if (said) name = name.replace(at, `“${said}”`);
    }
    const on = w.asks?.on;
    const target = on && !w.name.includes(on) ? await of(on) : "";
    if (target && !name.includes(target)) name = `${target}: ${name}`;
    const ties = on ? { data: { ...w.data, ties: [on] } } : {};
    return name === w.name ? { ...w, ...ties } : { ...w, ...ties, name: clip(name, 140) };
  }));
};
const waitingAll = async (c: Ctx, run: RunPort): Promise<Draft[]> => {
  const [{ items, approvals }, wants] = await Promise.all([waitingHere(c), said(c, ["want"], true)]);
  return [...(await toPost(c)), ...(await byName(c, wants.filter((w) => w.state?.id === "waiting"))), ...(await Promise.all(oneYes(items).map(async (t) => (await waitingThing(c, t, run, approvals)).thing)))];
};
export const createKinds = (run: RunPort): Kind[] => [
  { id: "waiting", one: "Waiting on you", many: "Waiting on you", says: "What only a person can say yes or no to.", list: (c) => waitingAll(c, run), get: async (c, id) => (await waitingItem(c, id, run))?.thing ?? null },
  GOALS,
  IDEAS,
  EVIDENCE,
  RESEARCH,
  SHARES,
  SIGNALS,
  FLOWS,
  WAKES,
  STEPS,
  WORKED,
  nextKind(run),
  FORKS, PLAYS,
  APPROACHES, MONEY, OFFERS,
  BUSINESS,
  VIEW,
  LINEUP,
  FOUND,
  OWN_KINDS,
  PART,
  PRODUCT_PART,
  PICTURE,
  CODER,
  wholeKind((c) => waitingAll(c, run)),
  CAPTAIN,
  QUESTION,
  HYPOTHESIS,
  BET,
  AROUND,
  { id: "break", one: "Break", many: "Where it broke", says: "A day a number left what it had been doing, and stayed there.", list: async (c) => { const h = await c.happened(); return h.shifts.map((s) => breakThing(c, h, s)); } },
  {
    id: "change", one: "Change", many: "What was done", says: "Something done to the product, and what came of it. The answer is worked out from the numbers each time; nobody can write one.",
    list: async (c) => { const h = await c.happened(); return h.history.map((t) => changeThing(c, h, t)); },
  },
  {
    id: "page", one: "Page", many: "Parts of the site", says: "A page, or a part of the site made of many (/events/*).",
    list: async (c) => pageThings(c, ...(await Promise.all([c.happened(), c.said.packs()]))),
    get: async (c, id) => (id.startsWith("/") ? productThing(c, addressOf(c.product, "page", id), id) : null),
    inside: async (c, id) => { const [h, granted] = await Promise.all([c.happened(id), c.said.packs()]); const at = addressOf(c.product, "page", id); return [{ kind: "break", things: h.shifts.map((s) => breakThing(c, h, s)) }, { kind: "change", things: h.history.map((t) => changeThing(c, h, t)) }, { kind: "page", things: pageThings(c, h, granted).filter((p) => p.at !== at) }]; },
  },
  WORK_KIND,
  {
    id: "version", one: "Version", many: "Versions being tried", says: "Main, and each bet on a different buyer, promise, price or product.",
    list: async (c) => (await namedBranches(c.gtm, c.product)).map((b): Draft => ({
      at: addressOf(c.product, "version", b.id), kind: "version", name: b.name, says: b.verdict.says || "No prediction yet.",
      state: { id: b.status, label: b.main ? "Main" : b.verdict.tone === "ahead" ? "Ahead" : b.verdict.tone === "behind" ? "Behind" : "Being tried", tone: b.verdict.tone === "ahead" ? "good" : b.verdict.tone === "behind" ? "bad" : "quiet" },
      ...(b.prediction ? { more: [`Predicts: ${b.prediction.says}. Passes at ${b.prediction.pass || "a number nobody has set"}${b.prediction.by ? ` by ${shortDay(b.prediction.by)}` : ""}.`] } : {}),
      values: [{ id: "people", label: "People on it", value: b.people }, { id: "count", label: "Counted so far", value: b.n }],
      ...(b.since ? { day: b.since } : {}),
      can: [canDo("work"), canDo("predict"), canDo("draft"), canDo("rename"), ...(b.prediction ? [canDo("count"), canDo("call")] : []), ...(b.main || b.merged ? [] : [canDo("take-in")]), ...(b.main ? [] : [canDo("drop-version")])],
    })),
  },
  {
    id: "fact", one: "Fact", many: "Facts", says: "Something true of the product, and whether anything still proves it.",
    list: async (c) => { const o = await c.gtm.truth.offer(c.product); return [...o.claims, ...o.held].map((f): Draft => ({ at: addressOf(c.product, "fact", f.id), kind: "fact", name: f.text, says: f.status === "verified" ? "Proven." : f.status === "stale" ? "What proved it has changed." : f.status === "removed" ? "What proved it is gone." : "Nothing proves it yet.", state: { id: f.status, label: f.status === "verified" ? "Proven" : "Not proven", tone: f.status === "verified" ? "good" : f.status === "removed" || f.status === "stale" ? "bad" : "wait" }, ...(f.confirmedOn ? { day: f.confirmedOn.slice(0, 10) } : {}), can: [...(f.status === "verified" ? [] : [prefill("confirm-fact", { says: f.text })]), prefill("drop-fact", { says: f.text })] })); },
  },
  {
    id: "copy", one: "Piece of copy", many: "Words that go out", says: "Copy that speaks for the product. Tract never sends it.",
    list: async (c) => allows(c.from.people, c.product) ? Promise.all((await c.gtm.assets.list(c.product)).map(async (a): Promise<Draft> => ({ at: addressOf(c.product, "copy", a.id), kind: "copy", name: await draftName(c, a), says: clip(wordsIn(a).body.replace(/\s+/g, " "), 200), more: [wordsIn(a).body], state: a.delivered || a.published ? { id: "out", label: "Out", tone: "good" } : a.approved ? { id: "approved", label: "Approved, not out yet", tone: "wait" } : { id: "draft", label: "A draft", tone: "quiet" }, can: [canDo("work"), prefill("draft", { id: a.id, kind: a.kind }, { title: a.shown.title, body: a.body }), ...(a.approved ? [canDo("publish")] : []), ...(a.items.some((i) => i.state === "approved") ? [prefill("mark-sent", {}, {}, { item: a.items.filter((i) => i.state === "approved").map((i) => i.key) })] : []), canDo("rule"), canDo("drop-copy")] }))) : [],
  },
  {
    id: "lesson", one: "Lesson", many: "Learned elsewhere", says: "What was concluded about the other products here, the ones closest to this one first. A view, never a fact, and it may not hold here.",
    list: async (c) => (await lessonsFor(c.gtm, c.product, "", c.from.reads)).map((l): Draft => ({ at: l.at, kind: "lesson", name: clip(l.says, 140), says: `Thought by ${l.by} about ${l.space}, ${shortDay(l.day)}.`, day: l.day, by: l.who, ...(l.says.length > 140 ? { more: [l.says] } : {}), links: [{ as: "about", to: l.about, name: l.about }] })),
  },
  PERSONS,
  CHECKS,
  CARDS,
  WORKSPACES,
  SURFACES,
  LIVES,
  SOURCES,
  ITEMS,
  CAPABILITIES,
  AUTHORITY,
  RECEIPT,
  ACCESS,
  { id: "said", one: "Statement", many: "What was said", says: "Everything anyone said through the protocol, newest first, as they said it.", list: (c) => said(c) },
  standsKind({ waiting: (c) => waitingAll(c, run), said: (c) => said(c) }),
];
