// An intent's own environment (docs/specs/business-lab.md): what's on record is gathered into a shelf per
// business, src/core/intent.ts reads the sentence, src/core/intentenv.ts puts the surfaces together. The
// kinds here are the things those surfaces show that nothing else had: the questions still open, what
// could be true, what's been bet and what came, a day looked into, one step of a system. All worked out on
// read; nobody writes one. `intend` keeps a composed environment as a workspace, changed by `arrange`.

import { z } from "zod";
import { briefingOf, composeIntent, possibleFor, systemAt, type Composed, type Item, type Shelf } from "../core/intentenv.ts";
import { addDays, localDay, shortDay } from "../core/dates.ts";
import { readIntent, wordsOf, stem } from "../core/intent.ts";
import { must } from "../core/must.ts";
import type { Happened, ShiftSeen } from "../core/record.ts";
import { count, monthly, percent } from "../core/system.ts";
import type { StepData } from "../core/systemread.ts";
import { turnInto, type Turnable } from "../core/turn.ts";
import { newIdIn, type Surface } from "../core/workspace.ts";
import { ownPane } from "../core/panes.ts";
import { readPanes, surfacesOf } from "../core/panesaid.ts";
import { readOrder, type Ordered } from "../core/saidact.ts";
import { readWorkspace } from "./workspaces.ts";
import { addressOf, partsOfAddress } from "../protocol/client.ts";
import type { Address } from "../protocol/types.ts";
import { GtmError } from "../shared/errors.ts";
import type { Act, Doing } from "./acts.ts";
import { backing, readThinking } from "./ideas.ts";
import { createKinds, partName, type Ctx, type Draft, type Kind } from "./kinds.ts";
import { allows, plainAddress } from "./said.ts";
import { systemIn } from "./system.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const Words = z.string().trim().min(2).max(300);
export const IntendIn = z.strictObject({ text: Words.describe("What you're trying to do, in your own words"), name: z.string().trim().min(1).max(80).optional(), selected: z.string().max(500).optional().describe("The address of what's pointed at"), into: z.string().max(500).optional().describe("A workspace to add the panes to, when the words ask to see things"), all: z.boolean().optional().describe("Said while looking at every business: panes that name none are about all of them") });

// Once a look, however many things ask.
const memo = <T>(c: Ctx, key: string, make: () => Promise<T>): Promise<T> => {
  let r = c.memo.get(key) as Promise<T> | undefined;
  if (!r) c.memo.set(key, (r = make()));
  return r;
};

// The same reader, on another business, sharing what was already read.
const otherThan = (c: Ctx, product: string): Ctx => {
  if (product === c.product) return c;
  const had = new Map<string, Promise<Happened>>();
  return {
    ...c,
    product,
    happened(pages) {
      let h = had.get(pages ?? "");
      if (!h) had.set(pages ?? "", (h = c.gtm.record.happened({ product, ...(pages ? { pages: pages.split(",") } : {}) })));
      return h;
    },
  };
};
const everyone = async (c: Ctx): Promise<Ctx[]> => (await c.gtm.truth.list()).filter((p) => allows(c.from.reads, p.id)).map((p) => otherThan(c, p.id));

const kindsNow = () => createKinds({ runner: () => null });
const listed = async (c: Ctx, id: string): Promise<Draft[]> => memo(c, `listed ${c.product} ${id}`, async () => ((await kindsNow().find((k) => k.id === id)?.list(c)) ?? []));
const asItem = (d: Draft): Item => ({ at: d.at, kind: d.kind, name: d.name, says: d.says, day: d.day, state: d.state, values: d.values, more: d.more, links: d.links?.map((l) => ({ as: l.as, to: l.to })), can: d.can?.map((x) => ({ act: x.act, label: x.label, needs: x.needs })), ...(d.kind === "person" ? { said: d.data?.said === true } : {}) });

// ---- what could be true

interface Source {
  says: string;
  at?: string;
  url?: string;
}
interface Hypothesis {
  id: string;
  says: string;
  for: Source[];
  against: Source[];
  unknown: string[];
}
const hypothesesOf = async (c: Ctx): Promise<Hypothesis[]> =>
  memo(c, `hypotheses ${c.product}`, async () => {
    const P = c.product;
    const [offer, { system, parts }, thinking, people, versions] = await Promise.all([c.gtm.truth.offer(P), systemIn(c), readThinking(c.gtm, P), listed(c, "person"), c.gtm.branches(P).catch(() => [])]);
    const out: Hypothesis[] = [];
    const n = (v: number) => Math.round(v).toLocaleString("en-US");
    const paid = system.steps.find((x) => x.role === "pay")?.number?.value ?? 0;
    const audiences = offer.audiences.map((a) => a.who).slice(0, 3);
    for (const [k, who] of audiences.entries()) {
      const words = new Set(wordsOf(who).map(stem));
      const theirs = people.filter((p) => wordsOf(`${p.says} ${(p.more ?? []).join(" ")}`).map(stem).filter((w) => words.has(w)).length >= 1);
      out.push({ id: `buyer-${k + 1}`, says: `Who buys: ${who.replace(/\.$/, "")}.`, for: theirs.slice(0, 5).map((p) => ({ says: clip(p.says, 160), at: p.at })), against: [], unknown: [theirs.length ? `Whether any of them would pay: ${paid ? `${n(paid)} payments are counted, none tied to this group` : "no payment is counted"}.` : "Nothing kept from anyone uses these words."] });
    }
    const many = parts.filter((p) => p.views >= 100);
    const ctr = (p: (typeof many)[number]) => p.clicks / p.views;
    const best = [...many].sort((a, b) => ctr(b) - ctr(a))[0];
    const wide = [...many].sort((a, b) => b.views - a.views)[0];
    const pageAt = async (name: string) => (await listed(c, "page")).find((d) => d.name === name)?.at;
    const seen = async (p: (typeof many)[number]): Promise<Source> => {
      const at = await pageAt(p.name);
      return { says: `${n(p.clicks)} clicks from ${n(p.views)} times shown (${percent(ctr(p))}), ${p.pages} ${p.pages === 1 ? "page" : "pages"}.`, ...(at ? { at } : {}) };
    };
    if (best) out.push({ id: "draw", says: `What brings people: ${best.name}.`, for: [await seen(best)], against: wide && wide !== best && ctr(wide) * 2 < ctr(best) ? [{ ...(await seen(wide)), says: `${wide.name} is shown far more and clicked far less: ${n(wide.clicks)} from ${n(wide.views)}.` }] : [], unknown: ["Nothing records what they do after arriving."] });
    if (system.earns.price) {
      const price = system.earns.price;
      out.push({ id: "price", says: `People will pay $${n(price.amount)}${price.per === "once" ? "" : ` a ${price.per}`}.`, for: paid ? [{ says: `${n(paid)} payments are counted.`, at: systemAt(P) }] : [], against: [], unknown: paid ? [] : ["No payment is recorded, so nobody has shown it yet."] });
      const other = system.earns.ways.find((w) => w.per !== price.per);
      if (other) out.push({ id: "other-way", says: `They'd rather pay $${n(other.amount)} a ${other.per} than $${n(price.amount)} ${price.per === "once" ? "once" : `a ${price.per}`}.`, for: [{ says: `Both are written in the offer: ${clip(other.says, 140)}`, at: systemAt(P) }], against: [], unknown: [`Nobody has been offered one against the other. At $${n(monthly(other))} a month it takes ${n(price.amount / Math.max(0.01, monthly(other)))} months to make one $${n(price.amount)} sale.`] });
    }
    const stay = system.steps.find((x) => x.role === "stay");
    const bet = offer.bet?.says;
    if (bet && /come(s)? back|return|every week|again|renew|stay/i.test(bet)) out.push({ id: "return", says: clip(bet, 200), for: [], against: [], unknown: [stay?.number ? "" : "Nothing counts who comes back."].filter(Boolean) });
    for (const x of thinking.ideas.filter((i) => !i.away).slice(0, 4)) {
      const b = backing(x);
      out.push({ id: `idea-${partsOfAddress(x.at).id}`, says: clip(`${x.name}: ${x.says}`, 240), for: x.evidence.filter((e) => !e.away && e.way === "for" && e.check?.state === "found").slice(0, 5).map((e) => ({ says: clip(e.words, 160), at: e.at, ...(e.url ? { url: e.url } : {}) })), against: x.evidence.filter((e) => !e.away && e.way === "against" && e.check?.state === "found").slice(0, 5).map((e) => ({ says: clip(e.words, 160), at: e.at, ...(e.url ? { url: e.url } : {}) })), unknown: b.for + b.against ? [] : ["No page has been found for it or against it."] });
    }
    for (const v of versions.filter((x) => !x.main && x.status !== "killed" && x.status !== "merged" && x.prediction?.says).slice(0, 3)) out.push({ id: `version-${v.id}`, says: clip(v.prediction?.says ?? "", 240), for: v.n ? [{ says: `${n(v.n)} counted so far.`, at: addressOf(P, "version", v.id) }] : [], against: [], unknown: [v.verdict.says || "Not enough to tell."] });
    return out;
  });
const hypothesisDraft = (c: Ctx, h: Hypothesis): Draft => ({
  at: addressOf(c.product, "hypothesis", h.id),
  kind: "hypothesis",
  name: h.says,
  says: h.for.length || h.against.length ? `${h.for.length} for, ${h.against.length} against. ${h.unknown[0] ?? ""}`.trim() : (h.unknown[0] ?? "Nothing on record either way."),
  state: h.for.length && !h.against.length ? { id: "for", label: "Something for it", tone: "quiet" } : h.against.length ? { id: "contested", label: "Contested", tone: "wait" } : { id: "guess", label: "A guess", tone: "wait" },
  values: [{ id: "for", label: "For it", value: h.for.length }, { id: "against", label: "Against it", value: h.against.length }],
  more: [...h.for.map((s) => `For: ${s.says}`), ...h.against.map((s) => `Against: ${s.says}`), ...h.unknown.map((u) => `Unknown: ${u}`)],
  links: [...h.for, ...h.against].flatMap((s) => (s.at ? [{ as: "source", to: s.at, name: clip(s.says, 100) }] : [])).slice(0, 10),
  data: h as unknown as Record<string, unknown>,
  can: [],
});

// ---- what's been bet, and what came

const betsOf = async (c: Ctx): Promise<Draft[]> =>
  memo(c, `bets ${c.product}`, async () => {
    const P = c.product;
    const [{ system }, h, versions] = await Promise.all([systemIn(c), c.happened(), c.gtm.branches(P).catch(() => [])]);
    const { canDo } = await import("./acts.ts");
    const stepName = (id: string) => system.steps.find((x) => x.id === id)?.label ?? id;
    const bet = (id: string, name: string, v: { step: string; expected: string; came: string; spent?: string; day?: string; state: Draft["state"]; says: string; more?: string[]; about?: Address }): Draft => ({
      at: addressOf(P, "bet", id), kind: "bet", name: clip(name, 100), says: clip(v.says, 300), ...(v.day ? { day: v.day } : {}), ...(v.state ? { state: v.state } : {}),
      values: [{ id: "step", label: "Step", value: v.step }, { id: "expected", label: "Expected", value: v.expected }, { id: "came", label: "Came", value: v.came }, { id: "spent", label: "Spent", value: v.spent ?? "Nothing recorded" }],
      ...(v.more ? { more: v.more } : {}), ...(v.about ? { links: [{ as: "about", to: v.about, name }] } : {}), can: [canDo("work")],
    });
    const out: Draft[] = [];
    for (const e of system.experiments) out.push(bet(`x-${partsOfAddress(e.at).id}`, e.what, { step: stepName(e.step), expected: `${percent(e.low)} to ${percent(e.high)}`, came: e.came ? `${percent(e.came.value)} (${count(e.came.top)} of ${count(e.came.of)})` : "Not back", day: e.day, state: e.came ? { id: "running", label: "Read", tone: "quiet" } : { id: "waiting", label: "Not back", tone: "wait" }, says: e.cameSays, more: [e.worth.says], about: e.at }));
    for (const b of versions.filter((x) => !x.main && x.prediction)) out.push(bet(`v-${b.id}`, b.name, { step: b.offer.price ? "Paid" : "Found", expected: `${b.prediction?.says ?? ""}${b.prediction?.pass ? `; passes at ${b.prediction.pass}` : ""}`, came: b.n ? `${count(b.n)} counted` : "Not back", ...(b.since ? { day: b.since.slice(0, 10) } : {}), state: { id: b.status, label: b.status === "merged" ? "Kept" : b.status === "killed" ? "Stopped" : "Being tried", tone: b.status === "merged" ? "good" : "quiet" }, says: b.verdict.says || "No prediction has reached its date yet.", about: addressOf(P, "version", b.id) }));
    // What shipped with an answer the numbers give: the nearest thing to a bet that has come back.
    for (const t of [...h.hurt, ...h.worked, ...h.seen].slice(0, 8)) out.push(bet(`c-${t.id}`, t.says, { step: stepName("visit"), expected: "Nobody said what to expect", came: h.hurt.includes(t) ? "Went down after" : h.seen.includes(t) ? "Seen more, hardly anyone came" : "More came after", day: t.day, state: h.hurt.includes(t) ? { id: "hurt", label: "Went down after", tone: "bad" } : { id: "worked", label: "More came after", tone: "good" }, says: `Shipped ${shortDay(t.day)}. Being after it doesn't make it the cause.`, about: addressOf(P, "change", t.id) }));
    return out;
  });

// ---- a day looked into

interface Around {
  day: string;
  shifts: { metric: string; before: number; after: number; where: string[] }[];
  moves: { metric: string; before: number | null; after: number | null }[];
  shipped: { day: string; says: string }[];
  elsewhere: { site: string; times: number }[];
  rules: { out: boolean | null; says: string }[];
}
const aroundOf = async (c: Ctx, day: string): Promise<Around> => {
  const h = await c.happened();
  const near = (s: ShiftSeen) => s.day >= addDays(day, -3) && s.day <= addDays(day, 3);
  const shifts = h.shifts.filter(near);
  const mean = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x !== null);
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  };
  const moves = h.lines.map((l) => ({
    metric: `${l.source} ${l.metric}`,
    before: mean(l.days.filter((d) => d.day >= addDays(day, -14) && d.day < day).map((d) => d.value)),
    after: mean(l.days.filter((d) => d.day >= day && d.day <= addDays(day, 13)).map((d) => d.value)),
  })).filter((m) => m.before !== null || m.after !== null);
  const shipped = h.history.filter((t) => t.day >= addDays(day, -7) && t.day <= addDays(day, 2)).map((t) => ({ day: t.day, says: clip(t.says, 140) }));
  const elsewhere = shifts.flatMap((s) => s.elsewhere);
  // Another of theirs that moved the same way the same days points away from this product.
  const rose = shifts.length > 0 && shifts.every((s) => s.after > s.before);
  const flat = elsewhere.filter((e) => e.times > 0.6 && e.times < 1.6);
  const same = elsewhere.filter((e) => (rose ? e.times >= 1.6 : e.times <= 0.6));
  const rules: Around["rules"] = [];
  if (!shifts.length) rules.push({ out: null, says: `No number left its usual range within three days of ${shortDay(day)}.` });
  // Said with how much each did move, so "not everyone" can be checked against the number.
  const moved = (t: number) => (Math.round(Math.abs(1 - t) * 100) < 5 ? "held level" : `${t < 1 ? "fell" : "rose"} ${Math.round(Math.abs(1 - t) * 100)}%`);
  if (flat.length && !same.length) rules.push({ out: true, says: `Unlikely to be something that hit everyone: ${[...new Map(flat.map((e) => [e.site, e])).values()].map((e) => `${e.site} ${moved(e.times)}`).join(", ")} those days, far less than here.` });
  if (same.length) rules.push({ out: false, says: `${[...new Set(same.map((e) => e.site))].join(", ")} ${rose ? "rose" : "fell"} too, so it may not be about this product.` });
  const parts = shifts.flatMap((s) => s.where);
  if (parts.length) rules.push({ out: null, says: `It's in parts of the site, not all of it: ${[...new Set(parts.slice(0, 4).map((w) => partName(w.about)))].join(", ")}.` });
  rules.push(shipped.length ? { out: null, says: `${shipped.length} ${shipped.length === 1 ? "change" : "changes"} shipped in the week before. Close in time doesn't make any of them the cause; check the ones that touch those parts first.` } : { out: true, says: "Nothing of yours shipped in the week before, as far as the repository shows." });
  rules.push({ out: null, says: "Can't tell from here which searches lost it: search isn't read by what people typed." });
  return { day, shifts: shifts.map((s) => ({ metric: `${s.source} ${s.metric}`, before: Math.round(s.before * 10) / 10, after: Math.round(s.after * 10) / 10, where: s.where.slice(0, 4).map((w) => `${partName(w.about)}: ${count(w.before)} to ${count(w.after)} a day`) })), moves, shipped, elsewhere: [...new Map(elsewhere.map((e) => [e.site, e])).values()], rules };
};
const aroundDraft = async (c: Ctx, day: string): Promise<Draft> => {
  const a = await aroundOf(c, day);
  const worst = [...a.shifts].sort((x, y) => x.after / Math.max(1, x.before) - y.after / Math.max(1, y.before))[0];
  const more = [
    ...a.shifts.map((f) => `${f.after > f.before ? "Rose" : "Fell"}: ${f.metric}, about ${count(f.before)} a day before, ${count(f.after)} after.${f.where.length ? ` ${f.where.join("; ")}.` : ""}`),
    ...a.moves.filter((m) => !a.shifts.some((f) => f.metric === m.metric)).map((m) => `${m.metric}: ${m.before === null ? "not read" : count(m.before)} a day in the two weeks before, ${m.after === null ? "not read" : count(m.after)} from the day.`),
    ...a.shipped.map((s) => `Shipped ${shortDay(s.day)}: ${s.says}`),
    ...a.rules.map((r) => `${r.out === true ? "Ruled out" : r.out === false ? "Ruled in" : "Open"}: ${r.says}`),
  ];
  return {
    at: addressOf(c.product, "around", day),
    kind: "around",
    name: `Around ${shortDay(day)}`,
    says: worst ? `${worst.metric} went from ${count(worst.before)} to ${count(worst.after)} a day around ${shortDay(day)}.` : `Nothing left its usual range around ${shortDay(day)}.`,
    day,
    values: [{ id: "shipped", label: "Changes that week", value: a.shipped.length }, ...(worst ? [{ id: "before", label: "Before", value: worst.before }, { id: "after", label: "After", value: worst.after }] : [])],
    more,
    data: a as unknown as Record<string, unknown>,
    can: [],
  };
};

// ---- one step of a system

const stepDraft = async (c: Ctx, x: StepData): Promise<Draft> => {
  const { canDo } = await import("./acts.ts");
  const age = x.number && x.number.old > 3 ? `, ${x.number.old} days old` : "";
  return {
    at: addressOf(c.product, "system-step", x.id),
    kind: "system-step",
    name: x.label,
    says: x.number ? `${count(x.number.value)}${x.number.days === null ? " to date" : ` in ${x.number.days} days`} (${x.number.source}${age}).` : `Not measured. ${x.missing ?? ""}`,
    state: x.broke ? { id: "broke", label: "Fell", tone: "bad" } : x.number ? { id: "measured", label: "Measured", tone: "quiet" } : { id: "dark", label: "Not measured", tone: "wait" },
    values: [{ id: "count", label: "In the window", value: x.number?.value ?? null }, { id: "into", label: "From the step before", value: x.rate ? Math.round(x.rate.value * 10_000) / 100 : null, unit: "%" }],
    more: [...x.acting.slice(0, 6).map((a) => `${a.name}: ${a.says}`), ...x.could.map((k) => `Could: ${k.says}`)],
    links: x.acting.slice(0, 10).map((a) => ({ as: a.is, to: a.at, name: clip(a.name, 100) })),
    data: x as unknown as Record<string, unknown>,
    can: ["assume-step", "expect", "set-system"].map((a) => canDo(a)),
  };
};

// ---- the shelf, and composing from it

const shelfOf = async (c: Ctx): Promise<Shelf> =>
  memo(c, `shelf ${c.product}`, async () => {
    const [{ system }, people, pages, changes, breaks, copy, facts, cards, ideas, bets, hyps, h] = await Promise.all([
      systemIn(c), listed(c, "person"), listed(c, "page"), listed(c, "change"), listed(c, "break"), listed(c, "copy"), listed(c, "fact"), listed(c, "card"), listed(c, "idea"), betsOf(c), hypothesesOf(c), c.happened(),
    ]);
    const known = await c.gtm.truth.list();
    const arch = await c.gtm.truth.architecture(c.product);
    const since = addDays(h.today, -29);
    const spent = (await c.gtm.budget.spentOn(c.product, since)) + (await c.gtm.activity.cost(c.product, since));
    const sites = arch.nodes.flatMap((n) => (n.kind === "surface" && n.url && /^https?:/.test(n.url) && n.status === "live" ? [n.url] : []));
    return {
      space: c.product,
      name: known.find((p) => p.id === c.product)?.name ?? c.product,
      system,
      people: people.map(asItem), pages: pages.map(asItem), changes: changes.map(asItem), breaks: breaks.map(asItem), copy: copy.filter((d) => d.state?.id !== "out").map(asItem), facts: facts.map(asItem), cards: cards.map(asItem), ideas: ideas.map(asItem), bets: bets.map(asItem), hypotheses: hyps.map((x) => asItem(hypothesisDraft(c, x))),
      sites: sites.length ? sites : h.sites.map((s) => (/^https?:/.test(s) ? s : `https://${s.replace(/^sc-domain:/, "")}`)),
      payments: system.steps.filter((x) => x.role === "pay" && x.number).length,
      spent: Math.round(spent * 100) / 100,
    };
  });

const shelvesFor = async (c: Ctx): Promise<Shelf[]> => {
  const all = await everyone(c);
  return (await Promise.all(all.map((x) => shelfOf(x).catch((e: unknown) => {
    // One whose file can't be read doesn't take the others with it.
    if (e instanceof GtmError) return null;
    throw e;
  })))).flatMap((s) => (s ? [s] : []));
};

// Where a thing is, read as anyone would read it.
const thingAt = async (c: Ctx, at: string): Promise<Item | null> => {
  const p = partsOfAddress(plainAddress(at));
  if (!p.kind || !p.id || !allows(c.from.reads, p.space)) return null;
  const k = kindsNow().find((x) => x.id === p.kind);
  if (!k) return null;
  const x = otherThan(c, p.space);
  const d = (k.get ? await k.get(x, p.id) : null) ?? (await k.list(x)).find((t) => partsOfAddress(t.at).id === p.id);
  return d ? asItem(d) : null;
};

// Words that only ask to see things make panes, read from the words alone: nothing about any business is
// worked out until somebody looks (docs/adr/0055). Null: it's a question, an aim or an instruction.
const panesIn = async (c: Ctx, text: string, context: string | null): Promise<Composed | null> => {
  const all = (await c.gtm.truth.list()).filter((p) => allows(c.from.reads, p.id));
  const own = (await c.gtm.statements.granted()).filter((g) => g.space === "~" || (context ? g.space === context : allows(c.from.reads, g.space))).flatMap((g) => (g.pack.kinds ?? []).map(ownPane));
  const said = readPanes(text, all.map((p) => ({ space: p.id, name: p.name })), own);
  if (!said) return null;
  // Said of no business, from no business, it's about all of them.
  const read = { ...said, on: said.on ?? (context ? null : "*") };
  const surfaces = surfacesOf(read);
  const named = read.on && read.on !== "*" ? [read.on] : read.only.length ? read.only : context ? [context] : [];
  const spaces = named.flatMap((id) => all.filter((p) => p.id === id).map((p) => ({ space: p.id, name: p.name, why: said.on || said.only.length ? "you named it" : "you're in it" })));
  const unread = read.unread;
  return {
    ...(read.refuses ? { refuses: read.refuses } : {}),
    intent: readIntent(text, localDay()),
    name: read.name,
    spaces,
    step: null,
    aim: null,
    understood: [`Panes: ${surfaces.map((s) => s.name).join(", ")}${read.on === "*" && !read.only.length ? ", on every business" : ""}.`, ...(unread.length ? [`Not read: ${unread.join(", ")}.`] : [])],
    unread,
    questions: [],
    surfaces,
    held: [],
    will: "Makes these panes. Nothing runs and nothing goes out.",
    possible: possibleFor(undefined, null, readIntent(text, localDay()), { daily: 0, left: 0 }),
  };
};
export const composedIn = async (c: Ctx, text: string, context: string | null, selected: string | null): Promise<{ composed: Composed; shelves: Shelf[] }> => {
  const panes = selected ? null : await panesIn(c, text, context);
  if (panes) return { composed: panes, shelves: [] };
  const [shelves, stage, on] = await Promise.all([memo(c, "shelves", () => shelvesFor(c)), c.gtm.budget.today(), selected ? thingAt(c, selected) : null]);
  const composed = composeIntent(readIntent(text, localDay()), shelves, { context, selected: on, stage: { daily: stage.daily, left: stage.left } });
  return { composed, shelves };
};

// Without the workings of each model, which only whoever draws it needs: asked for with `where` draw.
const light = (s: Surface): Surface => (s.model ? { ...s, model: { ...s.model, inputs: s.model.inputs, outputs: s.model.outputs } } : s);
export const intentThing = async (c: Ctx, text: string, context: string | null, selected: string | null): Promise<Draft> => {
  const words = text.trim().slice(0, 300);
  if (words.length < 2) throw new GtmError("Say what you're trying to do.", 400, "invalid");
  const { composed, shelves } = await composedIn(c, words, context, selected);
  const { canDo } = await import("./acts.ts");
  const { intent: read, ...rest } = composed;
  return {
    at: addressOf(context ?? "~", "intent", words),
    kind: "intent",
    name: composed.name,
    says: composed.understood.join(" "),
    more: [...briefingOf(composed, shelves), composed.will],
    data: { ...rest, concerns: read.concerns.map((x) => x.id), surfaces: composed.surfaces.map(light), held: composed.held.map(light) } as unknown as Record<string, unknown>,
    can: [{ ...canDo("intend") }],
  };
};

export const possibleThing = async (c: Ctx, id: string): Promise<Draft> => {
  const [shelves, stage, on] = await Promise.all([shelvesFor(c), c.gtm.budget.today(), id === "now" ? null : thingAt(c, id)]);
  const space = on ? partsOfAddress(on.at).space : c.product;
  const p = possibleFor(shelves.find((s) => s.space === space) ?? shelves[0], on, null, stage);
  const line = (x: { act: string; says: string }) => `${x.act}: ${x.says}`;
  return {
    at: addressOf(c.product, "possible", id),
    kind: "possible",
    name: on ? `What can be done with ${clip(on.name, 60)}` : "What can be done now",
    says: `${p.now.length} things happen when said, ${p.yes.length} wait for your yes.`,
    more: [...p.now.map((x) => `Now, ${line(x)}`), ...p.yes.map((x) => `Needs a yes, ${line(x)}`), ...p.missing.map((m) => `Not connected: ${m.what}. It would open: ${m.opens}.`), `Never: ${p.never.join(" ")}`],
    data: p as unknown as Record<string, unknown>,
  };
};

// ---- the kinds

const intentOf = (q: Parameters<Kind["list"]>[1], f: string): string | undefined => q?.where?.find((w) => w.field === f && typeof w.is === "string")?.is as string | undefined;
const QUESTION_STATE = { here: { id: "here", label: "Answered here", tone: "good" }, research: { id: "research", label: "Needs research", tone: "wait" }, model: { id: "model", label: "Needs a number from you", tone: "wait" }, people: { id: "people", label: "Needs people", tone: "wait" }, code: { id: "code", label: "Needs code", tone: "wait" }, connect: { id: "connect", label: "Needs something connected", tone: "wait" } } as const;
export const QUESTION: Kind = {
  id: "question", one: "Open question", many: "What's open", says: "Each question an intent raises, and what answering it takes. Ask with where: intent is what was said.",
  asked: true,
  narrows: true,
  field: (d, f) => ((v) => (typeof v === "string" ? v : null))(d.data?.[f]),
  // Composed once over every business, not once for each.
  across: (cs, q) => (cs[0] ? QUESTION.list(cs[0], q) : Promise.resolve([])),
  async list(c, q) {
    const text = intentOf(q, "intent");
    if (!text) return [];
    const context = intentOf(q, "in");
    const { composed } = await composedIn(c, text, context ?? null, null);
    const main = composed.step?.space ?? composed.spaces[0]?.space ?? c.product;
    const { canDo } = await import("./acts.ts");
    return composed.questions.map((x): Draft => ({
      at: addressOf(main, "question", `${x.id}:${text}`),
      kind: "question",
      name: x.asks,
      says: x.why,
      state: QUESTION_STATE[x.from],
      data: { ...x, intent: text, ...(context ? { in: context } : {}) },
      can: [canDo("direct"), canDo("explore")],
    }));
  },
  async get(c, id) {
    const cut = id.indexOf(":");
    if (cut < 0) return null;
    return (await QUESTION.list(c, { where: [{ field: "intent", is: id.slice(cut + 1) }] })).find((d) => partsOfAddress(d.at).id === id) ?? null;
  },
};
export const HYPOTHESIS: Kind = {
  id: "hypothesis", one: "Claim", many: "What could be true", says: "Competing claims about who buys and why, each with what's on record for and against it and what's unknown.",
  asked: true,
  list: async (c) => (await hypothesesOf(c)).map((h) => hypothesisDraft(c, h)),
};
export const BET: Kind = {
  id: "bet", one: "Bet", many: "Bets", says: "What was tried, on which step, what was expected, and what the numbers say came.",
  asked: true,
  list: betsOf,
};
export const AROUND: Kind = {
  id: "around", one: "Day looked into", many: "Days looked into", says: "Around one day: what moved, what shipped, what else moved, and what that rules in or out. The id is the day.",
  asked: true,
  async list(c) {
    const h = await c.happened();
    return Promise.all([...new Set(h.shifts.map((s) => s.day))].slice(0, 5).map((d) => aroundDraft(c, d)));
  },
  get: async (c, id) => (/^\d{4}-\d{2}-\d{2}$/.test(id) ? aroundDraft(c, id) : null),
};
export const SYSTEM_STEP: Kind = {
  id: "system-step", one: "Step", many: "Steps", says: "One step of how a business works: its number or the gap, what acts on it and what could be done.",
  asked: true,
  list: async (c) => Promise.all((await systemIn(c)).system.steps.map((x) => stepDraft(c, x))),
};

// ---- keeping it, turning it, and several ways at it

const ctxOf = async (d: Doing, space = d.space): Promise<Ctx> => {
  const had = new Map<string, Promise<Happened>>();
  return {
    gtm: d.gtm,
    said: d.gtm.statements,
    from: { key: d.key, who: d.by, publicKey: "", reads: d.reads, speaks: null, people: d.sees },
    product: space,
    memo: new Map(),
    happened: (pages) => {
      let h = had.get(pages ?? "");
      if (!h) had.set(pages ?? "", (h = d.gtm.record.happened({ product: space, ...(pages ? { pages: pages.split(",") } : {}) })));
      return h;
    },
  };
};

const ORDERED: Record<Ordered["is"], string> = {
  move: "Nothing was made. That moves money: ask `move`, from one objective to another, which says what each gives up.",
  authority: "Nothing was made. That gives authority: ask `authorize`, and a person reads the limits before saying yes.",
  reuse: "Nothing was made. That uses a setup on another business: ask `reuse`, there, with where it comes from.",
  try: "Nothing was made. That's a new approach: add it with `idea`.",
  undo: "Nothing was made. To take a change back, ask `undo-change` on the workspace, or `undo-each`.",
};

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 50).replace(/-+$/, "") || "intent";

// What was asked to be seen, put beside what's already there.
const addPanes = async (d: Doing, into: string, composed: Composed): Promise<string> => {
  const p = partsOfAddress(plainAddress(into));
  const w = p.kind === "workspace" && p.space === d.space ? await readWorkspace(d.gtm, d.space, p.id) : null;
  if (!w) throw new GtmError(`\`into\` is a workspace in ${d.space}: ${addressOf(d.space, "workspace", "main")}.`, 404, "not_found");
  const renamed = new Map<string, string>();
  const taken = [...w.surfaces];
  for (const s of composed.surfaces) {
    const id = newIdIn({ ...w, surfaces: taken }, s.id);
    renamed.set(s.id, id);
    taken.push({ ...s, id });
  }
  const added = taken.slice(w.surfaces.length).map((s) => (s.follows ? { ...s, follows: renamed.get(s.follows) ?? s.follows } : s));
  await d.gtm.workspaces.change(d.space, w.id, added.map((s) => ({ put: s })), { key: d.key, by: d.by, day: localDay() }, { first: w.id === "main" ? w : null });
  return `Added ${added.map((s) => s.name).join(", ")}: ${addressOf(d.space, "workspace", w.id)}.${composed.unread.length ? ` Not read: ${composed.unread.join(", ")}.` : ""}`;
};

export const INTENT_ACTS: Record<string, Act> = {
  intend: {
    label: "Work on this",
    input: IntendIn,
    needs: "nothing",
    where: "a product, with what you're trying to do",
    then: "A workspace is filled from what's on record. Nothing runs and nothing goes out.",
    undo: "Put it away.",
    shows: (i) => IntendIn.parse(i).text,
    async run(i, d) {
      const x = IntendIn.parse(i);
      const c = await ctxOf(d);
      const all = (await d.gtm.truth.list()).filter((p) => allows(d.reads, p.id));
      // An order to do something is never made into a page about it.
      const order = x.into || x.selected ? null : readOrder(x.text, all.map((p) => ({ space: p.id, name: p.name })));
      if (order) throw new GtmError(ORDERED[order.is], 400, "not_allowed");
      const context = !x.all && d.on && partsOfAddress(d.on).space === d.space ? d.space : null;
      const { composed } = await composedIn(c, x.text, context, x.selected ?? null);
      if (composed.refuses) throw new GtmError(composed.refuses, 400, "not_allowed");
      if (x.into) return addPanes(d, x.into, composed);
      // Words nothing read, naming no business, among several: it isn't answered with one of them.
      const said = composed.spaces.some((s) => s.why === "you named it" || s.why === "you're in it");
      if (!context && !said && !composed.surfaces.every((s) => s.look) && composed.unread.length && all.length > 1) throw new GtmError(`Nothing was made: “${composed.unread.join(", ")}” wasn't read. Say which business it's about, or name what to see: objectives, money, people, approaches, drafts.`, 400, "invalid");
      // It's kept under the business it's about, so it's headed by that one and never holds another's.
      const about = composed.spaces.length === 1 ? composed.spaces[0]?.space : undefined;
      const space = !context && d.person && about && all.some((p) => p.id === about) ? about : d.space;
      const surfaces = composed.spaces.length > 1 ? composed.surfaces : composed.surfaces.map((s) => (s.at ? { ...s, at: s.at.filter((a) => [space, "~"].includes(partsOfAddress(a).space)) } : s));
      // The same words ask for the same thing only where they're about the same businesses, filtered the same.
      const asks = (of: Surface[]) => JSON.stringify(of.map((s) => [s.look?.kind ?? s.shows, s.look?.space ?? "", s.look?.where ?? []]).sort());
      const kept = (await d.gtm.workspaces.list(space)).find((w) => w.goal === x.text && !w.away && (surfaces.every((s) => s.look) ? asks(w.surfaces) === asks(surfaces) : !w.surfaces.every((s) => s.look && !s.at)));
      if (kept) return `Already here: ${addressOf(space, "workspace", kept.id)}.`;
      let id = slug(composed.name);
      for (let k = 2; id === "main" || (await d.gtm.workspaces.read(space, id)); k++) id = `${slug(composed.name)}-${k}`;
      await d.gtm.workspaces.make(space, { id, name: x.name ?? composed.name, goal: x.text, surfaces, away: false, from: null, n: 0 }, { key: d.key, by: d.by, day: localDay() });
      return `Ready: ${addressOf(space, "workspace", id)}. ${composed.understood.join(" ")}`;
    },
  },
};

// What a surface or a thing shows, read to be turned into something else.
const turnables = async (d: Doing, s: Surface | null): Promise<Turnable[]> => {
  const c = await ctxOf(d);
  // A comparison of choices is still about the things the choices are at.
  const chosen = [...new Set((s?.options ?? []).flatMap((o) => (o.at ? [o.at] : [])))];
  const at = s?.at ?? (chosen.length ? chosen : d.on ? [d.on] : []);
  const out: Turnable[] = [];
  const read = async (a: string) => {
    const p = partsOfAddress(plainAddress(a));
    if (!allows(d.reads, p.space)) return;
    if (p.kind === "system" || (p.kind === "" && p.space === d.space)) {
      const { system } = await systemIn(otherThan(c, p.space));
      out.push({ at: systemAt(p.space), name: system.name, system });
    } else {
      const t = await thingAt(c, a);
      if (t) out.push({ at: t.at, name: t.name, item: t });
    }
  };
  for (const a of at) await read(a);
  if (s?.look) {
    const k = kindsNow().find((x) => x.id === s.look?.kind);
    if (k) for (const t of (await k.list(otherThan(c, s.look.space ?? d.space), s.look)).slice(0, s.look.limit ?? 20)) out.push({ at: t.at, name: t.name, item: asItem(t) });
  }
  return out;
};
export const turned = async (d: Doing, s: Surface | null, to: Surface["shows"]): Promise<Omit<Surface, "id"> | null> => {
  const made = turnInto(to, await turnables(d, s), s, localDay());
  return made ?? null;
};

// Several ways at one thing, without an agent: what its step says could be done, or what it can be asked.
export const ways = async (d: Doing): Promise<Omit<Surface, "id"> | null> => {
  const c = await ctxOf(d);
  if (!d.on) return null;
  const p = partsOfAddress(plainAddress(d.on));
  const { system } = await systemIn(otherThan(c, p.space));
  const on = p.kind === "system-step" ? p.id : (system.steps.find((x) => x.acting.some((a) => a.at === d.on))?.id ?? system.constraint.step);
  const step = must(system.steps.find((x) => x.id === on) ?? system.steps[0]);
  const { candidatesOf } = await import("../core/intentenv.ts");
  const shelf = await shelfOf(otherThan(c, p.space));
  const made = candidatesOf(shelf, 5, step.id);
  return made.options.length ? { shows: "compare", name: clip(`Ways at “${step.label}”`, 80), options: made.options, rows: made.rows, cells: made.cells, at: [d.on] } : null;
};
