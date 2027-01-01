// A business as it works, read through the protocol (docs/adr/0060). Everything in it comes from what is
// already kept: drawings and who went through them, results, versions, costs and standing yeses. What may
// be said about it here is only what nothing counts: what one costs to make, what's paid each month, and
// what limits it. Those stay somebody's word, and nobody can write a number that was measured. How it's
// shown is asked for in words (`view`) and kept apart from what it is.

import { z } from "zod";
import type { Happened } from "../core/record.ts";
import { brandName, brandsOn, uses } from "../core/brands.ts";
import { priceAhead } from "../core/ahead.ts";
import { addDays, localDay } from "../core/dates.ts";
import { builtFrom, builtOf, businessesIn, type Built } from "../core/found.ts";
import { boxAt } from "../core/flow.ts";
import { announces, raceSays, leakOf, leakSays, startingHere, startsFrom, wonAs, worthOffering } from "../core/growth.ts";
import { asOf, modelOf, modelWords, SAID, settled, SPAN, type BusinessFacts, type LoopFact, type Model, type SaidFact, type TryFact, type WayFact, type Went } from "../core/operating.ts";
import type { PartSeen } from "../core/lineup.ts";
import { MONEY_KINDS } from "../core/outcomes.ts";
import { sortOf } from "../core/signals.ts";
import { viewOf, type Offer, type View, type Viewed } from "../core/view.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Address } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { AUTHORITY } from "./authority.ts";
import { flowsIn, readFlows } from "./flows.ts";
import { itemOfRef, LIVE, type Item } from "./flowstore.ts";
import { readBusiness } from "./forks.ts";
import { readThinking } from "./ideas.ts";
import { loopsIn, ready, saidHere, type Loop1 } from "./growth.ts";
import type { Ctx, Draft, Kind } from "./kinds.ts";
import { allows } from "./said.ts";
import { AimIn, AssumeIn, BudgetIn, EndIn, ExpectIn, pathFacts, SetIn } from "./path.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);

// ---- what can only be said

const Entry = z
  .strictObject({
    is: z.enum(SAID).describe("each: what one costs to make or deliver. month: a cost paid every month whatever is sold. ads: what's paid to be seen. limit: the most that can be made. needs: something it stops without"),
    name: z.string().trim().min(1).max(60).optional().describe("What it's called: Flour and boxes, Rent, Oven space"),
    value: z.number().min(0).max(100_000_000).optional().describe("Dollars, or for a limit how many can be made"),
    per: z.enum(["week", "month"]).optional().describe("For ads and a limit. Left out, a month"),
    drop: z.literal(true).optional().describe("Take it back"),
  })
  .refine((e) => e.drop || e.is === "needs" || e.value !== undefined, "Say the number")
  .refine((e) => e.is === "each" || e.name !== undefined, "Say what it's called");
export const ShapeIn = z.strictObject({ say: z.array(Entry).min(1).max(20) });
const idOf = (e: z.infer<typeof Entry>): string => (e.is === "each" ? "each" : `${e.is}-${slug(e.name ?? "")}`);
const NAMED: Record<SaidFact["is"], string> = { each: "Each one costs", month: "Every month", ads: "Ads", limit: "At most", needs: "It needs" };
const entryWords = (e: z.infer<typeof Entry>): string =>
  e.drop ? `Take back: ${e.name ?? NAMED[e.is].toLowerCase()}` : e.is === "each" ? `Each one costs $${e.value ?? 0} to make` : e.is === "needs" ? `It can't be made without ${e.name ?? ""}` : e.is === "limit" ? `${e.name ?? ""}: at most ${e.value ?? 0} a ${e.per ?? "month"}` : `${e.name ?? ""}: $${e.value ?? 0} a ${e.per ?? "month"}`;

// In the order they were settled. An agent's word never takes the place of a person's.
const saidOn = async (c: Pick<Ctx, "said" | "product">): Promise<SaidFact[]> => {
  const wants = await c.said.wants(c.product, ["shape-business"]);
  if (!wants.length) return [];
  const done = await c.said.settledBy(wants.map((k) => k.seq));
  const out: SaidFact[] = [];
  const theirs = new Set<string>();
  for (const { k } of wants.flatMap((k) => ((s) => (s?.yes && s.state === "done" ? [{ k, order: s.order }] : []))(done.get(k.seq))).sort((a, b) => a.order - b.order)) {
    const said = k.s.is === "want" ? ShapeIn.safeParse(k.s.input) : null;
    if (!said?.success) continue;
    const person = k.by.is === "person";
    for (const e of said.data.say) {
      const id = idOf(e);
      if (!person && theirs.has(id)) continue;
      if (person) {
        if (e.drop) theirs.delete(id);
        else theirs.add(id);
      }
      out.push({ id, is: e.is, name: e.name ?? "", value: e.value ?? null, per: e.per ?? "month", by: person ? "you" : k.by.name, day: k.day, ...(e.drop ? { gone: true } : {}) });
    }
  }
  return out;
};

// ---- gathering

const SPREADS = /\b(friends?|refer\w*|recommend\w*|introduc\w*|reviews?|invit\w*|someone else|anyone else|who else|tell (a|your|their)|word of mouth|colleagues?|neighbou?rs?)\b/i;
const MOVING_ON = new Set(["payment", "cancel"]);
const started = (l: Loop1, sort: string): string => {
  const boxes = l.drawn ? startsFrom(l.drawn) : [];
  return (boxes.find((b) => b.sort?.toLowerCase() === sort.toLowerCase()) ?? (boxes.length === 1 ? boxes[0] : undefined))?.title || sortOf(sort).says;
};
const nameIn = async (c: Ctx): Promise<string> => (await c.gtm.truth.list()).find((p) => p.id === c.product)?.name ?? c.product;
// What its folder shows is there and isn't (../core/found.ts), for before anything is drawn or counted.
const hostOf = (url: string): string => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : url);
export const builtHere = async (c: Ctx): Promise<Built | null> => {
  const dir = (await c.gtm.truth.list()).find((p) => p.id === c.product)?.dir;
  if (!dir) return null;
  // Its server may be in the folder beside it: read together, as it was when it was brought in.
  const f = businessesIn(await c.gtm.projects.all(), [], localDay()).find((x) => x.dir === dir || x.also.includes(dir));
  if (f) return ["files", "code"].includes(f.sort) ? null : builtFrom(f);
  const one = await c.gtm.projects.one(dir);
  return one && builtOf(one);
};

const loopFacts = (loops: Map<string, Loop1>, refs: Map<number, string>): LoopFact[] => {
  const where = new Map<number, { l: Loop1; i: Item }>();
  for (const l of loops.values()) for (const i of l.items) where.set(i.id, { l, i });
  const sellers = [...loops.values()].filter((l) => l.drawn && wonAs(l.drawn) === "paid");
  const only = sellers.length === 1 ? sellers[0] : undefined;
  // Who passed it on: the loop before it, or whichever one a payment that started it came through.
  const before = (i: Item): { l: Loop1; i: Item } | null => {
    const up = itemOfRef(i.walker.up?.refs.at(-1) ?? "") ?? (i.signal.startsWith("result-") ? itemOfRef(refs.get(Number(i.signal.slice(7))) ?? "") : null);
    return up === null || up === i.id ? null : (where.get(up) ?? null);
  };
  const first = (i: Item): string => {
    let [at, hops] = [i, 0];
    for (let b = before(at); b && hops < 12; b = before(at)) [at, hops] = [b.i, hops + 1];
    const l = where.get(at.id)?.l;
    return l ? started(l, at.sort) : sortOf(at.sort).says;
  };
  return [...loops.values()].flatMap((l): LoopFact[] => {
    const { f, drawn, tally: t } = l;
    // One put away before anybody went through it was never part of the business.
    if (!drawn || (f.away && !l.items.length)) return [];
    const sells = wonAs(drawn) === "paid";
    const goals = drawn.boxes.filter((b) => b.kind === "goal").map((b) => b.id);
    const agents = drawn.boxes.filter((b) => b.kind === "agent" && !drawn.links.some((k) => k.tie && k.a === b.id));
    const money = Map.groupBy(l.own, (m) => m.item);
    const heard = Map.groupBy(l.heard, (m) => m.item);
    const words = `${f.name} ${drawn.boxes.map((b) => `${b.title} ${b.job ?? ""} ${b.says ?? ""}`).join(" ")}`;
    const starts = startsFrom(drawn).map((b) => ({ sort: (b.sort ?? "").toLowerCase(), says: b.title || sortOf(b.sort ?? "").says }));
    const tells = [...new Set([...drawn.boxes.filter((b) => announces(drawn, b)).map((b) => (b.sort ?? "").toLowerCase()), ...(sells ? MOVING_ON : [])])];
    const went = l.items.map((i, n): Went => {
      const g = l.gone[n];
      const b = before(i);
      const paid = money.get(i.id) ?? [];
      return {
        day: i.startedAt.slice(0, 10), moved: i.movedAt.slice(0, 10), live: LIVE.includes(i.state), waits: i.state === "person" || i.state === "post",
        via: b ? b.l.f.id : MOVING_ON.has(i.sort) && only && only !== l ? only.f.id : null, root: first(i),
        paid: paid.map((m) => m.day).sort()[0] ?? null, replied: (heard.get(i.id) ?? []).map((m) => m.day).sort()[0] ?? null,
        got: goals.some((x) => i.walker.visits[x]), left: g?.left ?? false, money: paid.map((m) => ({ id: m.id, day: m.day, value: m.value })),
      };
    });
    const first0 = [f.day, ...f.was.map((w) => w.day)].sort()[0] ?? f.day;
    return [{
      id: f.id, at: f.at, name: f.name, is: f.on ? (f.ended ? "ended" : "on") : f.last ? "off" : "drawing", since: [first0, ...went.map((w) => w.day)].sort()[0] ?? first0,
      starts, tells, sells, spreads: !sells && SPREADS.test(words), went,
      limits: f.on ? { a_day: f.on.a_day, spend: f.on.spend, spent: f.spent, until: f.on.until, asks: agents.every((b) => b.asks) } : null,
      uses: drawn.boxes.flatMap((b) => brandsOn(b).map((id) => ({ ...uses(brandName(id), b.kind === "signal" ? "Starts it" : b.title || "In a step", "its drawing"), brand: id }))),
      cost: l.cost ?? 0, lost: t ? leakSays(drawn, leakOf(drawn, t.counts)) : null,
      races: (t?.races ?? []).map((r) => ({ says: raceSays(drawn, r.race), ways: r.ways.map((w) => ({ name: ((b) => b?.job || b?.title || w.to)(boxAt(drawn, w.to)), n: w.n, won: w.won })) })),
    }];
  });
};

const ENDS: Record<string, TryFact["life"]> = { going: "going", paused: "paused", standing: "kept", taken: "kept", stopped: "stopped" };
const triesIn = async (c: Ctx, name: string): Promise<TryFact[]> => {
  const [read, branches, { ideas }] = await Promise.all([readBusiness(c, name), c.gtm.branches(c.product), readThinking(c.gtm, c.product)]);
  const buyers = (o: { audiences: { who: string }[] } | undefined) => o?.audiences.map((a) => a.who).join(", ") ?? "";
  const main = branches.find((b) => b.main);
  return read.nodes.flatMap((n): TryFact[] => {
    if (n.kind !== "fork") return [];
    const v = n.version ? partsOfAddress(n.version).id : null;
    const b = branches.find((x) => x.id === v || x.id === partsOfAddress(n.at).id);
    if (b?.main) return [];
    const takes = (n.takes ?? []).map((t) => ({ part: t.part, was: t.now, now: t.theirs }));
    // A version's own words, or an idea's: what a guess says is different is still what's different.
    const idea = ideas.find((i) => i.at === n.at);
    const theirs = b ? { buyer: buyers(b.offer), price: b.offer.price, promise: b.offer.promise } : idea ? { buyer: idea.who, price: idea.sums ? `$${idea.sums.price}` : "", promise: "" } : null;
    const now = { buyer: buyers(main?.offer), price: main?.offer.price ?? "", promise: main?.offer.promise ?? "" };
    const own = theirs ? (["buyer", "price", "promise"] as const).map((part) => ({ part, was: now[part], now: theirs[part] })).filter((x) => x.now && x.now !== x.was && !takes.some((t) => t.part === x.part)) : [];
    const at = [...n.steps].reverse().find((s) => s.reached);
    return [{ id: n.at, at: n.at, name: n.name, says: n.says, life: n.is ? (ENDS[n.is] ?? "going") : n.ended ? (n.ended.how === "kept" ? "kept" : "stopped") : "going", changes: [...takes, ...own], got: at?.label ?? "", paid: n.steps.some((s) => s.id === "paid" && s.reached), cost: n.cost, day: "" }];
  });
};

const factsNow = async (c: Ctx): Promise<{ facts: BusinessFacts; model: Model; parts: PartSeen[] }> => {
  const P = c.product;
  const name = await nameIn(c);
  const [h, offer, arch, { flows }, loops, outcomes, said, tries, rules, { facts: path, parts }, aDay, branches, built] = await Promise.all([
    c.happened(), c.gtm.truth.offer(P), c.gtm.truth.architecture(P), flowsIn(c), loopsIn(c), c.gtm.outcomes.list(P), saidOn(c), triesIn(c, name), AUTHORITY.list(c), pathFacts(c), c.gtm.budget.daily(), c.gtm.branches(P), builtHere(c),
  ]);
  const today = c.today ?? localDay();
  const currency = loops.unit === "$" ? "USD" : loops.unit;
  const clicks = h.lines.find((l) => l.source === "Google search" && l.metric === "clicks");
  const ways: WayFact[] = [
    ...(clicks ? [{ id: "google", at: addressOf(P, "part", "visit"), name: "Google search", days: clicks.days.map((d): [string, number | null] => [d.day, d.value]), from: "clicks Google counted" }] : []),
    // Somewhere they can be met that nothing here counts is still a way in: a gap to show, not one to leave out.
    ...arch.nodes.filter((n) => n.status === "live" && ((n.kind === "surface" && n.surface !== "owned" && !n.url) || (!clicks && n.kind === "surface" && n.url) || n.kind === "partner")).map((n): WayFact => ({ id: n.id, at: addressOf(P, "card", n.id), name: clip(n.url && n.kind === "surface" ? hostOf(n.url) : n.label, 60), days: [], from: "" })),
  ];
  const quoted = (s: string) => `“${s}”`;
  const facts: BusinessFacts = {
    space: P, name, today, unit: loops.unit,
    sells: { promise: offer.primaryPromise, offer: offer.offer, price: offer.price || (offer.pricingTiers[0]?.text ?? ""), who: (branches.find((b) => b.main)?.offer.audiences ?? offer.audiences).map((a) => ({ id: slug(a.who) || "someone", who: a.who })) },
    ways, loops: loopFacts(loops.by, new Map(outcomes.map((o) => [o.id, o.ref]))),
    took: outcomes.filter((o) => MONEY_KINDS.includes(o.kind) && o.currency === currency).map((o) => ({ id: o.id, day: o.observedAt.slice(0, 10), value: o.value, by: o.source })),
    said, tries, aDay, agents: await spent(c, today),
    rules: rules.flatMap((r) => (r.state?.id === "live" || r.state?.id === "never" ? [{ at: r.at, says: r.name.replace(/^Never: /, ""), never: r.state.id === "never", until: null }] : [])),
    changes: [
      ...h.history.map((x) => ({ day: x.day, says: clip(x.says, 120) })),
      ...flows.filter((f) => !f.away).flatMap((f) => [...f.was.map((w, i) => ({ day: w.day, says: i === f.was.length - 1 ? `${quoted(f.name)} was drawn` : `${quoted(f.name)} was redrawn` })), { day: f.day, says: f.was.length ? `${quoted(f.name)} was redrawn` : `${quoted(f.name)} was drawn` }]),
    ],
    path,
    ...(built ? { built } : {}),
  };
  return { facts, model: modelOf(facts), parts };
};
// What agents cost in the span that ends on a day.
const spent = async (c: Ctx, day: string): Promise<number> => {
  const since = async (d: string) => (await Promise.all([c.gtm.budget.spentOn(c.product, d), c.gtm.activity.cost(c.product, d)])).reduce((a, b) => a + b, 0);
  const [all, after] = await Promise.all([since(addDays(day, -(SPAN - 1))), day < (c.today ?? localDay()) ? since(addDays(day, 1)) : 0]);
  return Math.max(0, Math.round((all - after) * 100) / 100);
};
// Once a look, however many things ask.
export const modelIn = (c: Ctx): ReturnType<typeof factsNow> => {
  const key = `business ${c.product}`;
  let r = c.memo.get(key) as ReturnType<typeof factsNow> | undefined;
  if (!r) c.memo.set(key, (r = factsNow(c)));
  return r;
};

// ---- the business, now or as it stood on a day

// The days worth going back to: when it was started, when something changed, and when money came.
const daysOf = (f: BusinessFacts): { from: string; to: string; days: { day: string; in: number; came: number; says: string[] }[] } => {
  const by = new Map<string, { in: number; came: number; says: string[] }>();
  const on = (d: string) => {
    const x = by.get(d) ?? { in: 0, came: 0, says: [] };
    by.set(d, x);
    return x;
  };
  const back = addDays(f.today, -180);
  for (const t of f.took) if (t.day >= back) on(t.day).in += t.value;
  for (const l of f.loops) for (const w of l.went) if (w.via === null && w.day >= back) on(w.day).came += 1;
  for (const x of f.changes) if (x.day >= back) on(x.day).says.push(x.says);
  const days = [...by].map(([day, v]) => ({ day, in: Math.round(v.in * 100) / 100, came: v.came, says: v.says.slice(0, 4) })).sort((a, b) => (a.day < b.day ? -1 : 1));
  return { from: days[0]?.day ?? f.today, to: f.today, days };
};
const onDay = async (c: Ctx, day: string | null): Promise<{ f: BusinessFacts; m: Model; past: boolean }> => {
  const { facts: now, model } = await modelIn(c);
  if (day === null || day >= now.today) return { f: now, m: model, past: false };
  const f = { ...asOf(now, day), agents: await spent(c, day) };
  return { f, m: { ...modelOf(f), past: true }, past: true };
};
const stateOf = (m: Model): Draft["state"] => (!m.parts.some((p) => p.kind === "loop") ? { id: "empty", label: "Nothing drawn", tone: "wait" } : m.parts.some((p) => p.kind === "loop" && p.state === "on") ? { id: "running", label: "Running", tone: "good" } : { id: "still", label: "Nothing is on", tone: "wait" });
const businessThing = async (c: Ctx, day: string | null): Promise<Draft> => {
  const { m, past } = await onDay(c, day);
  const { canDo } = await import("./acts.ts");
  return {
    at: addressOf(c.product, "business", day ?? "now"), kind: "business", name: m.name, says: clip(m.holds.says, 300), state: stateOf(m),
    more: [...(past ? ["As it stood that day. What's written down, like the price and who it's for, is as it is now."] : []), ...modelWords(m)],
    values: m.money.lines.map((l) => ({ id: l.id, label: l.label, value: l.num.v, unit: m.unit })),
    data: { model: m, days: daysOf((await modelIn(c)).facts) } as unknown as Record<string, unknown>,
    links: m.parts.flatMap((p) => (p.at ? [{ as: p.kind, to: p.at, name: clip(p.name, 100) }] : [])).slice(0, 40),
    can: past ? [] : ["shape-business", "describe", "branch", "idea", "set-system", "aim", "assume-step", "expect", "end-bet", "give-budget"].map((a) => canDo(a)),
  };
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const BUSINESS: Kind = {
  id: "business",
  one: "How it runs",
  many: "How it runs",
  says: "The whole business as it works: who buys, how they come, what it sells, what runs, the money and what holds it back. Each number says whether it was counted, set, assumed or isn't known. Put a day in place of `now` for how it stood then.",
  asked: true,
  list: async (c) => [await businessThing(c, null)],
  // `main` is where the drawing of steps it replaced was.
  get: async (c, id) => (id === "now" || id === "main" ? businessThing(c, null) : DAY.test(id) ? businessThing(c, id) : null),
};

// ---- the same business, arranged for what somebody wants

const offersFor = async (c: Ctx, f: BusinessFacts, v: View): Promise<Offer[]> => {
  const t = v.projected?.tweak;
  if (!t) return [];
  const none = { space: c.product, change: null, shows: null };
  const loops = (await loopsIn(c)).by;
  if (t.of === "make") return [{ ...none, name: `Each one costs $${t.now} to make`, why: "It's used in every sum from here.", label: "Use that number", on: null, press: [{ act: "shape-business", input: { say: [{ is: "each", value: t.now }] } }] }];
  if (t.of === "stop" && t.part.startsWith("loop:")) {
    const l = loops.get(t.part.slice(5));
    return l?.f.on ? [{ ...none, name: `Turn off “${l.f.name}”`, why: "Whoever is on the way stops where they are.", label: "Turn it off", on: l.f.at, press: [{ act: "turn-off", input: {} }] }] : [];
  }
  if (t.of !== "price") return [];
  for (const x of f.loops.filter((l) => l.sells && l.is === "on").sort((a, b) => b.went.length - a.went.length)) {
    const l = loops.get(x.id);
    const ahead = l && t.was !== null ? priceAhead(l.f.text, t.was, t.now, v.because[0] ?? "") : null;
    const made = l && ahead ? ready(l, ahead) : null;
    if (l && ahead && made) return [{ name: ahead.says, why: "Half see the new price, and what each half pays is counted apart.", label: made.runs ? "Yes, run it" : "Add it", space: c.product, on: l.f.at, press: made.press, change: made.change, shows: made.change.shows }];
  }
  return [];
};

// The best loop here, offered to each of their other businesses that hasn't got it.
const reuseFor = async (c: Ctx, f: BusinessFacts): Promise<{ offers: Offer[]; elsewhere: Viewed["elsewhere"] }> => {
  const loops = (await loopsIn(c)).by;
  const best = f.loops.map((l) => ({ l, ...settled(l) })).filter((x) => ((t) => t && worthOffering(t))(loops.get(x.l.id)?.tally)).sort((a, b) => b.won / b.of - a.won / a.of)[0];
  const l = best && loops.get(best.l.id);
  const others = (await c.gtm.truth.list()).filter((p) => p.id !== c.product && allows(c.from.reads, p.id));
  const { readSignals } = await import("./signals.ts");
  const offers: Offer[] = [];
  const elsewhere: Viewed["elsewhere"] = [];
  for (const p of others.slice(0, 24)) {
    const flows = await readFlows(c.gtm, p.id).catch(() => null);
    if (!flows) continue;
    const mine = flows.filter((x) => !x.away);
    const on = mine.filter((x) => x.on && !x.ended).length;
    const has = l !== undefined && mine.some((x) => x.id === l.f.id || x.text === l.ran);
    elsewhere.push({ space: p.id, name: p.name, has, says: has ? "Has this one already." : on ? `${on} running there.` : "Nothing running there." });
    if (!l || !best || has) continue;
    const as = startingHere(l.ran, saidHere(flows, (await readSignals(c.gtm, p.id)).map((s) => s.sort)));
    offers.push({ name: `Use “${l.f.name}” in ${p.name}`, why: `${best.won} of ${best.of} here. Nobody knows yet if it works there.`, label: "Draw it there", space: p.id, on: null, press: [{ act: "use-here", input: { id: l.f.id, name: l.f.name, text: as.text, from: l.f.at } }], change: null, shows: null });
  }
  return { offers, elsewhere };
};

const viewThing = async (c: Ctx, id: string): Promise<Draft | null> => {
  const words = id.replace(/^[a-z]+(:[^~]*)?~/, "").trim();
  const on = /^([a-z]+(?::[^~]*)?)~/.exec(id)?.[1] ?? null;
  if (!words || words.length > 300) return null;
  const { f, m } = await onDay(c, null);
  const v = viewOf(f, words, { on, model: m });
  const more = v.lens === "across" ? await reuseFor(c, f) : { offers: await offersFor(c, f, v), elsewhere: [] };
  const data: Viewed = { view: v, ...more };
  return {
    at: addressOf(c.product, "view", id), kind: "view", name: clip(words, 120), says: clip(v.says, 300),
    more: [
      ...v.because,
      ...(v.projected ? [`In: ${v.projected.was.in.v ?? "not known"} would be ${v.projected.now.in.v ?? "not known"}. Left: ${v.projected.was.left.v ?? "not known"} would be ${v.projected.now.left.v ?? "not known"}. Worked out, not counted.`] : []),
      ...(v.levers?.levers.map((l) => `${l.name}: ${l.now} to ${l.need}. ${l.works ? "Could do it alone" : "Not alone"}. ${l.why} Rests on: ${l.rests}`) ?? []),
      ...(v.moved ? [...v.moved.moved.map((x) => x.says), ...v.moved.changes.map((x) => `Changed on ${x.day}: ${x.says}`)] : []),
      ...data.elsewhere.map((e) => `${e.name}: ${e.says}`),
      ...data.offers.map((o) => `Could be done: ${o.name}. ${o.why}`),
    ],
    data: data as unknown as Record<string, unknown>,
  };
};
export const VIEW: Kind = {
  id: "view",
  one: "A way of looking",
  many: "Ways of looking",
  says: "A business arranged for what somebody is trying to do. The id is the words: “double revenue without making more”, “why did sales stop”, “raise the price to $98”. With a part first and a ~, the words are about that part. A change comes back worked through the same model, marked as not counted.",
  asked: true,
  list: () => Promise.resolve([]),
  get: viewThing,
};

// ---- acts

const modelOn = async (d: Doing): Promise<Model> => (await modelIn(ctxOf(d))).model;
const ctxOf = (d: Doing): Ctx => {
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
const stepIn = ({ path: s }: Model, id: string) => {
  const step = s.steps.find((x) => x.id === id);
  if (!step) throw new GtmError(`There's no step ${id} here. There's ${s.steps.map((x) => x.id).join(", ")}.`, 404, "not_found");
  return step;
};
const at = (d: Doing): Address => addressOf(d.space, "business", "now");
// An address of the drawing of steps this replaced is still about the business.
const onBusiness = (d: Doing): void => {
  const on = partsOfAddress(d.on ?? "");
  if (d.on && d.on !== d.space && on.kind !== "business" && on.kind !== "system" && !(on.kind === "goal" && on.id.startsWith("aim-"))) throw new GtmError(`This is about ${at(d)}.`, 400, "invalid");
};

export const BUSINESS_ACTS: Record<string, Act> = {
  "set-system": {
    label: "Correct how it works",
    input: SetIn,
    needs: "nothing",
    then: "The steps change everywhere they're read. What a person says here is never overwritten by an agent.",
    undo: "Say it the way it was.",
    where: "a product, or how it runs",
    shows: (i) => JSON.stringify(SetIn.parse(i)),
    async check(i, d) {
      onBusiness(d);
      const x = SetIn.parse(i);
      const s = await modelOn(d);
      for (const step of x.steps ?? []) if (!step.role && !s.path.steps.some((y) => y.id === step.id)) throw new GtmError(`There's no step ${step.id}. To add one, say its role too.`, 404, "not_found");
    },
    run: async (_, d) => `Changed: ${at(d)}.`,
  },
  aim: {
    label: "Aim for something",
    input: AimIn,
    needs: "nothing",
    then: "The business is worked back from it: what every step would have to be.",
    undo: "Aim at something else.",
    where: "a product, or how it runs",
    shows: (i) => AimIn.parse(i).says,
    check: async (_, d) => onBusiness(d),
    run: async (_, d) => `Worked back from it: ${at(d)}.`,
  },
  "assume-step": {
    label: "Say what you think it is",
    input: AssumeIn,
    needs: "nothing",
    then: "It's used in the sums and shown as your guess until something measures it.",
    undo: "Clear it, or say another number.",
    where: "a product, or how it runs",
    shows: (i) => ((x) => (x.value === null ? `Take away the guess on ${x.what}` : `${x.what}: ${x.value}. ${x.why}`))(AssumeIn.parse(i)),
    async check(i, d) {
      onBusiness(d);
      const x = AssumeIn.parse(i);
      if (x.what !== "price" && x.what !== "churn") stepIn(await modelOn(d), x.what);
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
    where: "a product, or how it runs",
    shows: (i) => ((x) => `${x.what}: ${x.low} to ${x.high} in 100 reach ${x.step}`)(ExpectIn.parse(i)),
    async check(i, d) {
      onBusiness(d);
      const x = ExpectIn.parse(i);
      const s = await modelOn(d);
      const step = stepIn(s, x.step);
      if (s.path.steps[0] === step) throw new GtmError("Nothing comes before that step, so there's no share to expect.", 400, "invalid");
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
    where: "a product, or how it runs",
    shows: (i) => ((x) => [x.keep ? "Keep it going." : "Stop it.", x.why].filter(Boolean).join("\n\n"))(EndIn.parse(i)),
    async check(i, d) {
      onBusiness(d);
      const x = EndIn.parse(i);
      if (!(await modelOn(d)).path.tests.some((e) => e.at === x.bet)) throw new GtmError("There's nothing by that address being tried here.", 404, "not_found");
    },
    async run(i, d) {
      const x = EndIn.parse(i);
      const work = (await modelOn(d)).path.tests.find((e) => e.at === x.bet)?.work;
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
    where: "a product, or how it runs",
    shows: () => "Remove this business from Cofork. Its folder stays.",
    check: async (_, d) => onBusiness(d),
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
    where: "a product, or how it runs",
    shows: (i) => ((x) => (x.usd === null ? "Hand this business's share back" : `$${x.usd.toFixed(2)} a day of agent money for this business`))(BudgetIn.parse(i)),
    async check(i, d) {
      onBusiness(d);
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
  "shape-business": {
    label: "Say how it runs",
    input: ShapeIn,
    needs: "nothing",
    then: "It's used in the sums and shown as somebody's number, not one that was counted. What a person says here is never overwritten by an agent.",
    undo: "Say another number, or take it back.",
    where: "a product",
    shows: (i) => ShapeIn.parse(i).say.map(entryWords).join("\n"),
    check: (i, d) => {
      const x = ShapeIn.parse(i);
      const on = partsOfAddress(d.on ?? "");
      if (d.on && d.on !== d.space && on.kind !== "business") throw new GtmError(`This is about ${addressOf(d.space)}.`, 400, "invalid");
      if (new Set(x.say.map(idOf)).size !== x.say.length) throw new GtmError("The same thing is in there twice.", 400, "invalid");
      return Promise.resolve();
    },
    run: (i, d) => Promise.resolve(`${ShapeIn.parse(i).say.map(entryWords).join(". ")}: ${addressOf(d.space, "business", "now")}.`),
  },
};

