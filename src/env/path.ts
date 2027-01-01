// The way through a business, gathered and said (docs/adr/0061). The facts come from what Tract already
// holds; the steps, the numbers and the sums are src/core/path.ts, inside the one model. What a person or
// agent says here is which steps there are, an aim, a guess marked as a guess, and what they expect of
// something they're trying: never a number that was measured.

import { must } from "../core/must.ts";
import { z } from "zod";
import type { Happened } from "../core/record.ts";
import type { PartSeen } from "../core/lineup.ts";
import { ROLES, SHAPES, type Series } from "../core/steps.ts";
import { parseAim, type Assumption } from "../core/aim.ts";
import type { Acting, PathFacts, SaidAim, SaidTest, SetSystem } from "../core/path.ts";
import { addressOf } from "../protocol/client.ts";
import { readThinking } from "./ideas.ts";
import { partName, type Ctx } from "./kinds.ts";
import { allows, type Kept } from "./said.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day is YYYY-MM-DD");
const Percent = z.number().min(0).max(100);
const StepId = z.string().regex(/^[a-z][a-z0-9-]{0,30}$/, "a step's id, as the business names it");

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
  tests: SaidTest[];
}
const ACT_NAMES = ["set-system", "aim", "assume-step", "expect", "end-bet"];
const saidAbout = async (c: Pick<Ctx, "said" | "product">): Promise<SaidHere> => {
  const wants = await c.said.wants(c.product, ACT_NAMES);
  const out: SaidHere = { sets: [], aims: [], assumptions: [], tests: [] };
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
      const bet = i.success ? out.tests.find((x) => x.at === i.data.bet) : undefined;
      if (bet && i.success) bet.ended = { keep: i.data.keep, why: i.data.why, by: k.by.name };
    } else {
      const i = ExpectIn.safeParse(k.s.input);
      if (i.success) out.tests.push({ at: addressOf(c.product, "said", String(k.seq)), step: i.data.step, what: i.data.what, low: i.data.low / 100, high: i.data.high / 100, until: i.data.until ?? null, by: k.by.name, day: k.day, work: i.data.work ?? null });
    }
  }
  return out;
};

// ---- gathering

const seriesOf = (h: Happened): Series[] => h.lines.map((l) => ({ source: l.source, metric: l.metric, days: l.days.map((d) => [d.day, d.value] as [string, number | null]), through: h.coverage.find((c) => c.source === l.source && c.metric === l.metric)?.through ?? l.days.at(-1)?.day ?? h.today }));

export const pathFacts = async (c: Ctx): Promise<{ facts: PathFacts; parts: PartSeen[] }> => {
  const P = c.product;
  const people = allows(c.from.people, P);
  const [h, offer, arch, outcomes, rels, assets, branches, thinking, said] = await Promise.all([
    c.happened(),
    c.gtm.truth.offer(P),
    c.gtm.truth.architecture(P),
    c.gtm.outcomes.list(P),
    people ? c.gtm.relationships(P) : Promise.resolve([]),
    people ? c.gtm.assets.list(P) : Promise.resolve([]),
    c.gtm.branches(P),
    readThinking(c.gtm, P),
    saidAbout(c),
  ]);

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

  const facts: PathFacts = {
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
    tests: said.tests,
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

