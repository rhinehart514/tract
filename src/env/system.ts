// A business's working system, gathered and said (docs/specs/business-lab.md). The facts come from what
// Tract already holds; the steps, the numbers, the constraint and the sums are src/core/system*.ts,
// worked out on read. What a person or agent says here is which steps there are, an aim, a guess marked
// as a guess, and what they expect of something they're trying: never a number that was measured.

import { must } from "../core/must.ts";
import { z } from "zod";
import { addDays } from "../core/dates.ts";
import type { Happened } from "../core/record.ts";
import { lineupOf, lineupWords, type PartSeen, type Shares } from "../core/lineup.ts";
import { ROLES, SHAPES, type Series } from "../core/system.ts";
import { parseAim, type Assumption } from "../core/systemaim.ts";
import { systemOf, systemWords, type Acting, type SaidAim, type SaidExperiment, type SetSystem, type SystemData, type SystemFacts } from "../core/systemread.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Address } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { readThinking } from "./ideas.ts";
import { partName, type Ctx, type Draft, type Kind } from "./kinds.ts";
import { allows, type Kept } from "./said.ts";

const SYSTEM_ID = "main";
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day is YYYY-MM-DD");
const Percent = z.number().min(0).max(100);
const StepId = z.string().regex(/^[a-z][a-z0-9-]{0,30}$/, "a step's id, as the system names it");

export const SetIn = z.strictObject({
  earns: z.enum(SHAPES).optional().describe("How it makes money, when what was read is wrong"),
  price: z.number().positive().max(1_000_000).optional().describe("What one buyer pays, in dollars"),
  per: z.enum(["once", "month", "year"]).optional(),
  steps: z.array(z.strictObject({ id: StepId, label: z.string().trim().min(1).max(60).optional().describe("The business's own words for it"), role: z.enum(ROLES).optional(), drop: z.boolean().optional(), after: StepId.optional().describe("A new step goes after this one"), metric: z.string().trim().min(1).max(160).optional().describe("The name of a number that is already read, which counts this step") })).max(20).optional(),
});
export const AimIn = z.strictObject({ says: z.string().trim().min(3).max(300).describe("Like: $5,000 a month, 10 kits sold, 500 weekly visitors"), by: Day.optional() });
export const AssumeIn = z.strictObject({
  what: z.union([StepId, z.enum(["price", "churn"])]).describe("A step's id (the share that reaches it from the one before), price or churn"),
  value: z.number().min(0).max(1_000_000).nullable().describe("A share in 100, or dollars for price; null takes the guess away"),
  low: z.number().min(0).max(1_000_000).optional(),
  high: z.number().min(0).max(1_000_000).optional(),
  why: z.string().trim().max(300).default("").describe("Where it comes from. If it's a guess, say so"),
});
export const ExpectIn = z.strictObject({ work: z.string().max(300).optional().describe("The piece of work doing it, by address"), step: StepId, what: z.string().trim().min(3).max(200).describe("What is being tried"), low: Percent.describe("The share in 100 reaching the step, at worst"), high: Percent.describe("At best"), until: Day.optional() });
export const EndIn = z.strictObject({ bet: z.string().min(1).max(300).describe("Which, by its address"), keep: z.boolean().describe("True to keep doing it, false to stop"), why: z.string().trim().max(300).default("") });
export const BudgetIn = z.strictObject({ usd: z.number().min(0).max(10_000).nullable().describe("Dollars a day for this business's agents; null hands it back to everyone") });

// ---- what was said about it

interface SaidHere {
  sets: SetSystem[];
  aims: SaidAim[];
  assumptions: Assumption[];
  experiments: SaidExperiment[];
}
const ACT_NAMES = ["set-system", "aim", "assume-step", "expect", "end-bet"];
const saidAbout = async (c: Pick<Ctx, "said" | "product">): Promise<SaidHere> => {
  const wants = await c.said.wants(c.product, ACT_NAMES);
  const out: SaidHere = { sets: [], aims: [], assumptions: [], experiments: [] };
  if (!wants.length) return out;
  const settled = await c.said.settledBy(wants.map((k) => k.seq));
  const done = wants.flatMap((k: Kept) => ((s) => (s?.yes && s.state === "done" ? [{ k, s }] : []))(settled.get(k.seq))).sort((a, b) => a.s.order - b.s.order);
  for (const { k } of done) {
    if (k.s.is !== "want") continue;
    const person = k.by.is === "person";
    const who = { by: k.by.name, person, day: k.day };
    if (k.s.act === "set-system") {
      const i = SetIn.safeParse(k.s.input);
      if (i.success) out.sets.push({ ...i.data, steps: i.data.steps, ...who });
    } else if (k.s.act === "aim") {
      const i = AimIn.safeParse(k.s.input);
      if (i.success) out.aims.push({ says: i.data.says, date: i.data.by ?? null, ...who });
    } else if (k.s.act === "assume-step") {
      const i = AssumeIn.safeParse(k.s.input);
      if (!i.success) continue;
      const a = i.data;
      if (a.value === null) {
        out.assumptions = out.assumptions.filter((x) => x.what !== a.what);
        continue;
      }
      const share = a.what !== "price";
      const to = (v: number) => (share ? v / 100 : v);
      const v: number = a.value;
      out.assumptions.push({ what: a.what, value: to(v), low: to(a.low ?? v / 2), high: to(Math.min(a.high ?? v * 2, share ? 100 : Number.MAX_SAFE_INTEGER)), why: a.why, ...who });
    } else if (k.s.act === "end-bet") {
      const i = EndIn.safeParse(k.s.input);
      const bet = i.success ? out.experiments.find((x) => x.at === i.data.bet) : undefined;
      if (bet && i.success) bet.ended = { keep: i.data.keep, why: i.data.why, by: k.by.name };
    } else {
      const i = ExpectIn.safeParse(k.s.input);
      if (i.success) out.experiments.push({ at: addressOf(c.product, "said", String(k.seq)), step: i.data.step, what: i.data.what, low: i.data.low / 100, high: i.data.high / 100, until: i.data.until ?? null, by: k.by.name, day: k.day, work: i.data.work ?? null });
    }
  }
  return out;
};

// ---- gathering

const seriesOf = (h: Happened): Series[] => h.lines.map((l) => ({ source: l.source, metric: l.metric, days: l.days.map((d) => [d.day, d.value] as [string, number | null]), through: h.coverage.find((c) => c.source === l.source && c.metric === l.metric)?.through ?? l.days.at(-1)?.day ?? h.today }));

const factsOf = async (c: Ctx): Promise<{ facts: SystemFacts; parts: PartSeen[] }> => {
  const P = c.product;
  const people = allows(c.from.people, P);
  const [h, offer, arch, known, outcomes, rels, assets, branches, thinking, said] = await Promise.all([
    c.happened(),
    c.gtm.truth.offer(P),
    c.gtm.truth.architecture(P),
    c.gtm.truth.list(),
    c.gtm.outcomes.list(P),
    people ? c.gtm.relationships(P) : Promise.resolve([]),
    people ? c.gtm.assets.list(P) : Promise.resolve([]),
    c.gtm.branches(P),
    readThinking(c.gtm, P),
    saidAbout(c),
  ]);
  const name = known.find((p) => p.id === P)?.name ?? P;

  const acting: Record<string, Acting[]> = {};
  const put = (role: string, a: Acting) => (acting[role] ??= []).push(a);

  // The parts of its site, each over the days both numbers were read.
  const views = h.parts.find((x) => x.source === "Google search" && x.metric === "views")?.parts ?? [];
  const clicks = h.parts.find((x) => x.source === "Google search" && x.metric === "clicks")?.parts ?? [];
  const toolPaths = arch.nodes.filter((n) => n.kind === "surface" && /\b(estimator|calculator|checker|quiz|generator|planner|simulator|scanner|grader)\b/i.test(n.label)).flatMap((n) => (n.url ? [new URL(n.url, "https://x.invalid").pathname.replace(/\/$/, "")] : []));
  const parts: PartSeen[] = views.flatMap((v) => {
    const k = clicks.find((x) => x.about === v.about);
    if (!v.days || !k?.days) return [];
    const at = new Set(k.days.flatMap((d) => (d.value === null ? [] : [d.day])));
    const days = v.days.filter((d) => d.value !== null && at.has(d.day)).slice(-28);
    const on = new Set(days.map((d) => d.day));
    const root = must(v.about.split(",").pop()).replace(/\/\*$/, "").replace(/\/$/, "");
    const is = toolPaths.some((t) => root && (t === root || t.startsWith(`${root}/`))) ? "tool" : v.pages >= 50 ? "directory" : v.pages > 1 ? "article" : null;
    if (!is || !root) return [];
    return [{ space: P, name: partName(v.about), pages: v.pages, views: days.reduce((n, d) => n + (d.value as number), 0), clicks: k.days.filter((d) => on.has(d.day)).reduce((n, d) => n + (d.value ?? 0), 0), is }];
  });
  for (const p of [...parts].sort((a, b) => b.views - a.views).slice(0, 4)) put("visit", { is: "page", at: addressOf(P, "page", must(views.find((v) => partName(v.about) === p.name)).about), name: p.name, says: `${p.clicks.toLocaleString("en-US")} clicks from ${p.views.toLocaleString("en-US")} times shown, ${p.pages} ${p.pages === 1 ? "page" : "pages"}.` });
  for (const p of parts.filter((x) => x.is === "tool")) put("try", { is: "page", at: addressOf(P, "page", must(views.find((v) => partName(v.about) === p.name)).about), name: p.name, says: `${p.clicks.toLocaleString("en-US")} clicked into it from search.` });
  for (const x of h.history.slice(0, 5)) put("visit", { is: "change", at: addressOf(P, "change", x.id), name: clip(x.says, 100), says: x.day });
  for (const s of h.shifts.slice(-3)) put("shown", { is: "waiting", at: addressOf(P, "break", `${s.day} ${s.source} ${s.metric}`), name: `${s.source} ${s.metric} ${s.after < s.before ? "fell" : "rose"} on ${s.day}`, says: `${s.before} to ${s.after} a day.` });

  // Where people can meet it that isn't its own page, and what the price is said to be.
  for (const n of arch.nodes.filter((x) => (x.kind === "surface" && !x.url) || x.kind === "loop" || x.kind === "partner")) put("shown", { is: "channel", at: addressOf(P, "card", n.id), name: clip(n.label, 100), says: n.status === "live" ? "Live" : n.status === "building" ? "Being built" : "An idea" });
  if (offer.offer) put("pay", { is: "offer", at: addressOf(P), name: clip(offer.offer, 140), says: "What it offers, as written" });

  // Drafts to read, and versions being tried: a price is tried where money is, a different buyer where people are found.
  for (const a of assets.filter((x) => !x.delivered && !x.published && x.kind !== "changelog" && x.kind !== "page")) put("told", { is: "copy", at: addressOf(P, "copy", a.id), name: clip(a.shown.title || a.id, 100), says: a.approved ? "Approved, not sent" : "A draft" });
  const main = branches.find((b) => b.main);
  for (const b of branches.filter((x) => !x.main && x.status !== "killed" && x.status !== "merged" && (x.people > 0 || x.offer.price !== (main?.offer.price ?? "")))) {
    const priced = Boolean(b.offer.price) && b.offer.price !== (main?.offer.price ?? "");
    put(priced ? "pay" : "found", { is: "version", at: addressOf(P, "version", b.id), name: b.name, says: `${priced ? `${b.offer.price}. ` : ""}${b.people} ${b.people === 1 ? "person" : "people"} on it.` });
  }
  for (const i of thinking.ideas.filter((x) => !x.away && x.sums).slice(0, 4)) put("pay", { is: "idea", at: i.at, name: i.name, says: `Assumes ${must(i.sums).buy} in 100 buy at $${must(i.sums).price}.` });
  for (const r of rels.filter((x) => x.asks.length && x.said).slice(0, 8)) put("found", { is: "person", at: addressOf(P, "person", String(r.entity.id)), name: r.entity.org ? `${r.entity.name}, ${r.entity.org}` : r.entity.name, says: r.asks[0]?.themes[0] ?? "Said they have the problem" });

  const told = rels.filter((r) => r.steps.some((s) => s.stage === "told"));
  const reach = rels.length
    ? { found: rels.length, said: rels.filter((r) => r.said).length, told: told.length, answered: told.filter((r) => r.thread.some((t) => t.side !== "sent" && r.thread.some((u) => u.side === "sent" && u.on <= t.on && u !== t) && t.side === "back")).length, tried: rels.filter((r) => r.steps.some((s) => s.stage === "tried")).length, paid: rels.filter((r) => r.steps.some((s) => s.stage === "paid")).length, drafts: (acting.told ?? []).length, since: null }
    : null;

  const aims: SaidAim[] = [];
  const bet = offer.bet;
  if (bet?.test?.pass) aims.push({ says: bet.test.pass, date: bet.test.by || null, by: "the test you set", person: true, day: null });
  // The sentence a business was started with is an aim only when it has one in it.
  for (const g of thinking.goals.filter((x) => !x.away && !(x.start && parseAim(x.says, null, h.today).kind === "other"))) aims.push({ says: g.says, date: null, by: g.by.name, person: g.by.is === "person", day: g.day });
  aims.push(...said.aims);

  const facts: SystemFacts = {
    space: P,
    name,
    today: h.today,
    words: { offer: offer.offer, price: offer.price || (offer.pricingTiers[0]?.text ?? ""), promise: offer.primaryPromise, audiences: offer.audiences.map((a) => a.who), claims: offer.claims.map((x) => x.text) },
    cards: arch.nodes.map((n) => ({ kind: n.kind, label: n.label, note: n.notes ?? "" })),
    series: seriesOf(h),
    results: outcomes.map((o) => ({ kind: o.kind, value: o.value, currency: o.currency, day: o.observedAt.slice(0, 10), source: o.source, event: o.event ?? null })),
    reach,
    fell: h.shifts.map((s) => ({ kind: `${s.source}:${s.metric}`, day: s.day, before: s.before, after: s.after, where: s.where.map((w) => ({ name: partName(w.about), before: w.before, after: w.after })) })),
    from: fromWords(parts),
    moves: h.history.map((x) => ({ day: x.day, says: clip(x.says, 100) })),
    acting,
    sets: said.sets,
    aims,
    assumptions: said.assumptions,
    experiments: said.experiments,
    betSays: bet?.says || undefined,
    sites: h.sites.length,
    changes: h.history.length,
  };
  return { facts, parts };
};

// Which parts of the site bring people, against how often each was shown.
const fromWords = (parts: PartSeen[]): string[] => {
  const all = parts.reduce((n, p) => n + p.clicks, 0);
  const n = (v: number) => Math.round(v).toLocaleString("en-US");
  const best = [...parts].sort((a, b) => b.clicks - a.clicks)[0];
  const wide = [...parts].sort((a, b) => b.views - a.views)[0];
  if (!best || !all || best.clicks < all * 0.4) return [];
  return [
    `Of the clicks to its biggest parts, ${best.name} (${n(best.pages)} ${best.pages === 1 ? "page" : "pages"}) brought about ${Math.round((best.clicks / all) * 10)} in 10.`,
    ...(wide && wide !== best && wide.views > 500 && wide.clicks / wide.views < best.clicks / best.views / 3 ? [`${wide.name} (${n(wide.pages)} pages) was shown ${n(wide.views)} times for ${n(wide.clicks)} clicks.`] : []),
  ];
};

// Once a look, however many things ask.
export const systemIn = (c: Ctx): Promise<{ system: SystemData; parts: PartSeen[] }> => {
  const key = `system ${c.product}`;
  let r = c.memo.get(key) as Promise<{ system: SystemData; parts: PartSeen[] }> | undefined;
  if (!r) c.memo.set(key, (r = factsOf(c).then(({ facts, parts }) => ({ system: systemOf(facts), parts }))));
  return r;
};

const stateOf = (s: SystemData): Draft["state"] => (s.constraint.is === "broke" ? { id: "broke", label: "Broke", tone: "bad" } : s.constraint.is === "dark" ? { id: "dark", label: "Not measured past a step", tone: "wait" } : s.constraint.is === "volume" ? { id: "volume", label: "Too few arrive", tone: "wait" } : { id: s.constraint.is, label: "Measured", tone: "quiet" });
const thingOf = (c: Ctx, s: SystemData, canDo: (act: string) => NonNullable<Draft["can"]>[number]): Draft => ({
  at: addressOf(c.product, "system", SYSTEM_ID),
  kind: "system",
  name: s.name,
  says: clip(s.constraint.says, 300),
  state: stateOf(s),
  more: systemWords(s),
  values: s.steps.flatMap((x) => [
    ...(x.number ? [{ id: x.id, label: x.label, value: x.number.value, unit: x.number.days === null ? "to date" : `in ${x.number.days} days`, ...(x.number.from ? { over: { from: x.number.from, to: x.number.to, how: "sum" as const } } : {}) }] : [{ id: x.id, label: x.label, value: null }]),
    ...(x.rate ? [{ id: `into:${x.id}`, label: `Into ${x.label}`, value: Math.round(x.rate.value * 10_000) / 100, unit: "%" }] : []),
  ]),
  data: s as unknown as Record<string, unknown>,
  links: [...new Map(s.steps.flatMap((x) => x.acting).map((a) => [a.at, { as: a.is, to: a.at, name: clip(a.name, 100) }])).values()].slice(0, 30),
  can: ["set-system", "aim", "assume-step", "expect", "end-bet", "give-budget"].map((a) => canDo(a)),
});

export const SYSTEM: Kind = {
  id: "system",
  one: "System",
  many: "How it works",
  says: "The steps by which a stranger becomes money and stays, in this business's words: each with its number or the gap, the one that holds the rest back, and what would have to be true for the aim.",
  asked: true,
  // acts.ts comes back round to this file, so it's asked for when something is looked at.
  list: async (c) => {
    const [{ system }, { canDo }] = await Promise.all([systemIn(c), import("./acts.ts")]);
    return [thingOf(c, system, canDo)];
  },
};

// ---- every business together

const budgetOf = async (cs: Ctx[]): Promise<Shares> => {
  const gtm = must(cs[0]).gtm;
  const [t, by] = await Promise.all([gtm.budget.today(), gtm.budget.shares()]);
  const since = addDays((await must(cs[0]).happened()).today, -29);
  const spent30 = Object.fromEntries(await Promise.all(cs.map(async (c): Promise<[string, number]> => [c.product, Math.round(((await gtm.budget.spentOn(c.product, since)) + (await gtm.activity.cost(c.product, since))) * 100) / 100])));
  return { daily: t.daily, left: t.left, by: Object.fromEntries(Object.entries(by).filter(([p]) => cs.some((c) => c.product === p))), spent30 };
};
const sharedPeople = async (cs: Ctx[]): Promise<number> => {
  const own = cs.filter((c) => allows(c.from.people, c.product));
  const names = await Promise.all(own.map(async (c) => new Set((await c.gtm.relationships(c.product)).map((r) => (r.entity.email || r.entity.url || r.entity.name).toLowerCase()))));
  const seen = new Map<string, number>();
  for (const s of names) for (const n of s) seen.set(n, (seen.get(n) ?? 0) + 1);
  return [...seen.values()].filter((n) => n > 1).length;
};

export const LINEUP: Kind = {
  id: "lineup",
  one: "Side by side",
  many: "Every business side by side",
  says: "The same step across every business, where the next hour, dollar and agent would do most, what one learned that could fit another, and today's agent money.",
  asked: true,
  list: async () => [],
  across: async (cs) => {
    if (!cs.length) return [];
    const got = await Promise.all(cs.map(systemIn));
    const l = lineupOf(got.map((g) => g.system), { parts: got.flatMap((g) => g.parts), shared: await sharedPeople(cs), budget: await budgetOf(cs) });
    return [{ at: addressOf("~", "lineup", "all"), kind: "lineup", name: "Side by side", says: clip(l.next[0]?.says ?? l.agents.says, 300), more: lineupWords(l), data: l as unknown as Record<string, unknown>, links: l.businesses.map((b) => ({ as: "system", to: addressOf(b.space, "system", SYSTEM_ID), name: b.name })) }];
  },
};

// ---- acts

const systemOn = async (d: Doing): Promise<SystemData> => {
  const c = await ctxOf(d);
  return (await systemIn(c)).system;
};
const ctxOf = async (d: Doing): Promise<Ctx> => {
  const had = new Map<string, Promise<Happened>>();
  return {
    gtm: d.gtm,
    said: d.gtm.statements,
    from: { key: d.key, who: d.by, publicKey: "", reads: d.reads, speaks: null, people: d.sees },
    product: d.space,
    memo: new Map(),
    happened: (pages) => {
      let h = had.get(pages ?? "");
      if (!h) had.set(pages ?? "", (h = d.gtm.record.happened({ product: d.space, ...(pages ? { pages: pages.split(",") } : {}) })));
      return h;
    },
  };
};
const stepIn = (s: SystemData, id: string) => {
  const step = s.steps.find((x) => x.id === id);
  if (!step) throw new GtmError(`There's no step ${id} here. There's ${s.steps.map((x) => x.id).join(", ")}.`, 404, "not_found");
  return step;
};
const at = (d: Doing): Address => addressOf(d.space, "system", SYSTEM_ID);
const onSystem = (d: Doing): void => {
  const on = partsOfAddress(d.on ?? "");
  if (d.on && d.on !== d.space && on.kind !== "system" && !(on.kind === "goal" && on.id.startsWith("aim-"))) throw new GtmError(`This is about ${at(d)}.`, 400, "invalid");
};

export const SYSTEM_ACTS: Record<string, Act> = {
  "set-system": {
    label: "Correct how it works",
    input: SetIn,
    needs: "nothing",
    then: "The steps change everywhere they're read. What a person says here is never overwritten by an agent.",
    undo: "Say it the way it was.",
    where: "a product, or its system",
    shows: (i) => JSON.stringify(SetIn.parse(i)),
    async check(i, d) {
      onSystem(d);
      const x = SetIn.parse(i);
      const s = await systemOn(d);
      for (const step of x.steps ?? []) if (!step.role && !s.steps.some((y) => y.id === step.id)) throw new GtmError(`There's no step ${step.id}. To add one, say its role too.`, 404, "not_found");
    },
    run: async (_, d) => `Changed: ${at(d)}.`,
  },
  aim: {
    label: "Aim for something",
    input: AimIn,
    needs: "nothing",
    then: "The system is worked back from it: what every step would have to be.",
    undo: "Aim at something else.",
    where: "a product, or its system",
    shows: (i) => AimIn.parse(i).says,
    check: async (_, d) => onSystem(d),
    run: async (_, d) => `Worked back from it: ${at(d)}.`,
  },
  "assume-step": {
    label: "Say what you think it is",
    input: AssumeIn,
    needs: "nothing",
    then: "It's used in the sums and shown as your guess until something measures it.",
    undo: "Clear it, or say another number.",
    where: "a product, or its system",
    shows: (i) => ((x) => (x.value === null ? `Take away the guess on ${x.what}` : `${x.what}: ${x.value}. ${x.why}`))(AssumeIn.parse(i)),
    async check(i, d) {
      onSystem(d);
      const x = AssumeIn.parse(i);
      if (x.what !== "price" && x.what !== "churn") stepIn(await systemOn(d), x.what);
      if (x.what !== "price" && x.value !== null && (x.value > 100 || (x.high ?? 0) > 100)) throw new GtmError("A share is at most 100 in 100.", 400, "invalid");
    },
    run: async (i, d) => (AssumeIn.parse(i).value === null ? `The guess is gone: ${at(d)}.` : `Assumed, not measured: ${at(d)}.`),
  },
  expect: {
    label: "Try something on a step",
    input: ExpectIn,
    needs: "nothing",
    then: "What you expect is kept, and what's measured is set beside it. Nothing runs and nothing goes out.",
    undo: "Take it back.",
    where: "a product, or its system",
    shows: (i) => ((x) => `${x.what}: ${x.low} to ${x.high} in 100 reach ${x.step}`)(ExpectIn.parse(i)),
    async check(i, d) {
      onSystem(d);
      const x = ExpectIn.parse(i);
      const s = await systemOn(d);
      const step = stepIn(s, x.step);
      if (s.steps.indexOf(step) === 0) throw new GtmError("Nothing comes before that step, so there's no share to expect.", 400, "invalid");
    },
    run: async (_, d) => `Being tried: ${at(d)}.`,
  },
  "end-bet": {
    label: "Keep or stop it",
    input: EndIn,
    // Whether to go on is the person's call.
    ahead: false,
    then: "Kept, it stays on its step. Stopped, it comes off and any agent on it stops. What came of it is still read from the numbers.",
    undo: "Say the other.",
    where: "a product, or its system",
    shows: (i) => ((x) => [x.keep ? "Keep it going." : "Stop it.", x.why].filter(Boolean).join("\n\n"))(EndIn.parse(i)),
    async check(i, d) {
      onSystem(d);
      const x = EndIn.parse(i);
      if (!(await systemOn(d)).experiments.some((e) => e.at === x.bet)) throw new GtmError("There's nothing by that address being tried here.", 404, "not_found");
    },
    async run(i, d) {
      const x = EndIn.parse(i);
      const work = (await systemOn(d)).experiments.find((e) => e.at === x.bet)?.work;
      const id = work ? Number(partsOfAddress(work).id) : 0;
      if (!x.keep && id) {
        const r = await d.gtm.requests.get(id).catch(() => null);
        if (r?.product === d.space && (r.status === "running" || r.status === "open")) {
          d.runner?.stop(id);
          await d.gtm.requests.cancel(id).catch(() => undefined);
        }
      }
      return x.keep ? "Kept." : "Stopped.";
    },
  },
  "remove-business": {
    label: "Remove this business",
    input: z.strictObject({}),
    // Taking a business off the screen is the person's call.
    ahead: false,
    then: "It comes off every screen. Its folder and file stay where they are, with what's kept about it.",
    undo: "Bring its folder in again.",
    where: "a product, or its system",
    shows: () => "Remove this business from Cofork. Its folder stays.",
    check: async (_, d) => onSystem(d),
    async run(_, d) {
      const dir = (await d.gtm.truth.list()).find((p) => p.id === d.space)?.dir ?? "";
      await d.gtm.budget.setShare(d.space, null);
      await d.gtm.truth.forget(d.space);
      return `Removed. Its folder is still at ${dir}; bring that in to get it back.`;
    },
  },
  "give-budget": {
    label: "Set aside agent money",
    input: BudgetIn,
    // Money for agents is the person's to move, one yes at a time.
    ahead: false,
    then: "That much of each day's agent money is this business's: it gets no more, and no other uses it.",
    undo: "Hand it back.",
    where: "a product, or its system",
    shows: (i) => ((x) => (x.usd === null ? "Hand this business's share back" : `$${x.usd.toFixed(2)} a day of agent money for this business`))(BudgetIn.parse(i)),
    async check(i, d) {
      onSystem(d);
      const x = BudgetIn.parse(i);
      if (x.usd === null) return;
      const [t, by] = await Promise.all([d.gtm.budget.daily(), d.gtm.budget.shares()]);
      const rest = Object.entries(by).reduce((n, [p, v]) => (p === d.space ? n : n + v), 0);
      if (rest + x.usd > t + 1e-9) throw new GtmError(`The day is $${t.toFixed(2)} and $${rest.toFixed(2)} is set aside for others, so at most $${(t - rest).toFixed(2)} is free. Lower another share or raise the day.`, 400, "invalid");
    },
    async run(i, d) {
      const x = BudgetIn.parse(i);
      await d.gtm.budget.setShare(d.space, x.usd);
      return x.usd === null ? "Handed back." : `$${x.usd.toFixed(2)} a day is set aside: ${at(d)}.`;
    },
  },
};
