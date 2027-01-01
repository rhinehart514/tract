// An intent, read (./intent.ts), becomes an environment: which business and steps it's about, the
// questions it raises, and for each the surface that answers it, filled from what's on record. What can't
// be answered from here says what it would take. Layout follows from what matters most. Worked out on
// read and never stored as a claim: a surface names things, and they're read when somebody looks. Pure.

import type { Intent, QuestionId } from "./intent.ts";
import type { Meant } from "./naming.ts";
import { QUESTIONS, stem, wordsOf } from "./intent.ts";
import { meantBy } from "./naming.ts";
import { ready, run, type Input, type Model, type Output } from "./model.ts";
import { backwards, type Aim, type Backwards } from "./aim.ts";
import { lineupOf } from "./lineup.ts";
import { count } from "./numbers.ts";
import type { Model as Business } from "./operating.ts";
import { chainOf, type StepData } from "./path.ts";
import { monthly, type Price, type Role } from "./steps.ts";
import type { Option, Row, Surface } from "./workspace.ts";
import { must } from "./must.ts";

// As much of a thing as this needs.
export interface Item {
  at: string;
  kind: string;
  name: string;
  says: string;
  day?: string | undefined;
  state?: { id: string; label: string; tone: string } | undefined;
  values?: { id: string; value: number | string | null; unit?: string | undefined }[] | undefined;
  more?: string[] | undefined;
  can?: { act: string; label: string; needs: "nothing" | "yes" }[] | undefined;
  links?: { as: string; to: string }[] | undefined;
  // For a person: whether they said it themselves, or are only on file.
  said?: boolean | undefined;
}
// Everything on record about one business that an intent can be answered from.
export interface Shelf {
  space: string;
  name: string;
  model: Business;
  people: Item[];
  pages: Item[];
  changes: Item[];
  breaks: Item[];
  copy: Item[];
  bets: Item[];
  hypotheses: Item[];
  facts: Item[];
  cards: Item[];
  ideas: Item[];
  // Its live pages.
  sites: string[];
  payments: number;
  // What its agents cost over thirty days, in dollars.
  spent: number;
}
export interface Stage {
  daily: number;
  left: number;
}
export interface Question {
  id: QuestionId;
  asks: string;
  weight: number;
  // Where its answer comes from. "here": on screen now. The rest say what it would take.
  from: "here" | "research" | "model" | "people" | "code" | "connect";
  why: string;
}
export interface Possible {
  // Happens when said, by a person or an agent.
  now: { act: string; says: string; on?: string }[];
  yes: { act: string; says: string; on?: string }[];
  never: string[];
  missing: { what: string; opens: string }[];
}
export interface Composed {
  intent: Intent;
  name: string;
  spaces: { space: string; name: string; why: string }[];
  step: { space: string; id: string; label: string } | null;
  aim: string | null;
  understood: string[];
  unread: string[];
  // Why no business was taken from a word that might have meant one.
  unsure?: string | undefined;
  // What the record says straight out to a question, or about words nothing was composed for.
  answer?: string | undefined;
  // Set when the answer is about money taken: true whatever is being typed, so it shows at once.
  payment?: boolean | undefined;
  // Why nothing is made of it: Cofork doesn't do that.
  refuses?: string | undefined;
  questions: Question[];
  surfaces: Surface[];
  // Filled and left off the screen: put on with `arrange`.
  held: Surface[];
  will: string;
  possible: Possible;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const address = (space: string, kind: string, id: string) => [space, kind, id].map(encodeURIComponent).join("/");
export const businessAt = (space: string): string => address(space, "business", "now");
const value = (t: Item, id: string): number => ((v) => (typeof v === "number" ? v : 0))(t.values?.find((x) => x.id === id)?.value);

// The words people use for each kind of step, so "checkout" finds where money is taken.
const ROLE_WORDS: Record<Role, RegExp> = {
  shown: /\b(impressions?|shown|search results)\b/i,
  visit: /\b(visit\w*|click\w*|traffic|land\w*)\b/i,
  try: /\b(try|trial|estimator|calculator|activation|use it|demo)\b/i,
  join: /\b(sign[- ]?ups?|install\w*|register\w*|onboard\w*)\b/i,
  ask: /\b(quote|contact|enquir\w+|inquir\w+|checkout button|start button)\b/i,
  pay: /\b(pay\w*|buy\w*|checkout|purchas\w+|kits?|orders?|price)\b/i,
  stay: /\b(come back|retention|churn|renew\w*|stay|return\w*)\b/i,
  found: /\b(leads?|prospects?)\b/i,
  told: /\b(written to|outreach|emailed)\b/i,
  answered: /\b(replies|replied|answered)\b/i,
  list: /\b(listing|sellers?)\b/i,
};

// ---- which business

// Words too common to say which business, page or person somebody means.
const GENERIC = new Set("page pages site website people person customer customers user users list find faster fast quick money price pricing plan feature button form search saved free home more test tests thing things email data work job jobs news update post event events help good better sign signup problem".split(" "));
const distinct = (words: string[]): string[] => words.filter((w) => w.length >= 4 && !GENERIC.has(w));

const found = (s: Shelf): number => s.people.length;
const spoke = (s: Shelf): Item[] => s.people.filter((p) => p.said !== false);
const clicks = (s: Shelf): number => s.model.path.steps.find((x) => x.role === "visit")?.number?.value ?? 0;
const broke = (s: Shelf): StepData | undefined => s.model.path.steps.find((x) => x.broke && x.route === "main");

// Who has the records for what's asked, when nobody said which. The reason is told.
const best = (shelves: Shelf[], lead: string, i: Intent): { s: Shelf; why: string } => {
  const pick = (score: (s: Shelf) => number, why: (s: Shelf) => string) => {
    const s = [...shelves].sort((a, b) => score(b) - score(a) || clicks(b) - clicks(a))[0] as Shelf;
    return { s, why: score(s) > 0 ? why(s) : "it has the most on record" };
  };
  switch (lead) {
    case "why":
      return pick((s) => (broke(s) ? 1e6 : s.breaks.filter((b) => b.state?.tone === "bad").length), () => "it's where a number fell");
    case "buyers":
      return pick((s) => spoke(s).length * 1000 + found(s), (s) => {
        const n = spoke(s).length;
        return n === found(s) ? `${plural(n, "person", "people")} with the problem ${n === 1 ? "is" : "are"} kept there` : n ? `${plural(n, "person", "people")} who said they have the problem ${n === 1 ? "is" : "are"} on file there, among ${count(found(s))}` : `${count(found(s))} are on file there`;
      });
    case "meeting":
      return pick((s) => s.people.filter((p) => p.state?.id === "waiting-on-you").length * 100 + found(s), () => "it's where people are waiting or kept");
    case "money": {
      // With an amount, the price that asks the smallest share of the people who already arrive.
      const goal = i.aim?.kind === "money" ? i.aim.perMonth : null;
      if (goal) return pick((s) => (s.model.path.earns.price ? 1e6 / (1 + goal / monthly(s.model.path.earns.price) / Math.max(1, clicks(s))) : 0), () => "its price asks the smallest share of the people who arrive");
      return pick((s) => (s.model.path.earns.price ? 1e6 + clicks(s) + found(s) : 0), (s) => `it charges ${s.model.path.earns.price?.says ?? "a price"} and has people to sell to`);
    }
    // One already charged more than one way has the most to compare.
    case "models":
      return pick((s) => (s.model.path.earns.price ? (s.model.path.earns.ways.length ? 2 : 1) * 1e6 + clicks(s) + found(s) : 0), (s) => `it charges ${s.model.path.earns.price?.says ?? "a price"} and has people to sell to`);
    case "conversion":
    case "traffic":
      return pick((s) => (s.model.path.earns.price ? clicks(s) * 10 : clicks(s)), () => "it has the most measured visits to work with");
    case "market":
      return pick((s) => found(s) * 10 + s.hypotheses.length + s.ideas.length, () => "it has the most said by and about buyers");
    case "experiments":
      return pick((s) => s.bets.length * 1000 + (s.model.path.earns.price ? 500 : 0) + Math.min(499, clicks(s)), () => "it has the most to test and measure with");
    case "build":
      return pick((s) => s.changes.length * 10 + clicks(s) / 100, () => "it has the most changes in its code");
    case "announce":
      return pick((s) => s.copy.length * 100 + found(s), () => "it has drafts waiting and people to tell");
    case "writing":
      return pick((s) => (broke(s) ? 2e6 : 0) + s.changes.length * 10 + clicks(s), () => "the most has happened there");
    case "retention":
      return pick((s) => (s.model.path.steps.some((x) => x.role === "stay") ? 1 : 0) * 1000 + clicks(s), () => "it's the one that would need people back");
    default:
      return pick((s) => (broke(s) ? 1e6 : clicks(s)), () => "it has the most going on");
  }
};

const whose = (i: Intent, shelves: Shelf[], context: string | null, lead: string, meant: Meant): { chosen: { s: Shelf; why: string }[]; all: boolean } => {
  const low = i.says.toLowerCase();
  // Named in the words beats the one being looked at.
  const by = shelves.filter((s) => meant.named.includes(s.space));
  if (by.length) return { chosen: by.map((s) => ({ s, why: "you named it" })), all: false };
  // A question about money with no business in it is about all of them.
  if (i.everyBusiness || ((lead === "budget" || lead === "costs") && !context) || (i.payment && !context && !/\b(buy|bought)\b (?!it\b|yet\b|any)(?:\w+ )?\w{3,}/.test(low))) return { chosen: shelves.map((s) => ({ s, why: "it's one of them" })), all: true };
  const here = shelves.find((s) => s.space === context);
  if (here) return { chosen: [{ s: here, why: "you're in it" }], all: false };
  // A word that's only one business's (its tool, a part of its site, somebody it knows) says which.
  // Not a word already called too doubtful to take a name from.
  const doubted = new Set(meant.unsure.map((u) => u.word.toLowerCase()));
  const words = wordsOf(low).filter((w) => !GENERIC.has(w) && !doubted.has(w));
  const has = (s: Shelf) => new Set([...s.model.path.steps.map((x) => x.label), ...[...s.pages, ...s.people, ...s.facts, ...s.cards].flatMap((t) => [t.name, t.says])].flatMap(wordsOf));
  const vocab = shelves.map((s) => ({ s, words: has(s) }));
  const only = words.flatMap((w) => ((at) => (at.length === 1 ? [{ w, s: (at[0] as { s: Shelf }).s }] : []))(vocab.filter((v) => v.words.has(w))));
  if (only[0]) return { chosen: [{ s: only[0].s, why: `“${only[0].w}” is only on its record` }], all: false };
  // A word that fits several names doesn't pick one, but it does rule the rest out.
  const several = meant.unsure.find((u) => u.spaces.length > 1);
  return { chosen: [best(several ? shelves.filter((s) => several.spaces.includes(s.space)) : shelves, lead, i)], all: false };
};

// ---- the step it's about

const focusOf = (s: Shelf, i: Intent, lead: string): StepData | undefined => {
  const main = s.model.path.steps.filter((x) => x.route === "main");
  const low = i.says.toLowerCase();
  const words = i.rest.map(stem);
  const by = (r: Role) => s.model.path.steps.find((x) => x.role === r);
  // Words no concern read can still be about one of its pages or steps.
  const touches = (x: StepData) => wordsOf(`${x.label} ${x.acting.map((a) => `${a.name} ${a.says}`).join(" ")}`).map(stem).some((w) => words.includes(w) && !GENERIC.has(w));
  const meantStep = i.unread ? main.find(touches) : undefined;
  if (meantStep) return meantStep;
  const said = s.model.path.steps.find((x) => distinct(wordsOf(x.label)).map(stem).some((w) => words.includes(w) && !/^(used|click|paid|found|shown|writt)/.test(w))) ?? main.find((x) => lead !== "money" && ROLE_WORDS[x.role].test(low) && !(x.role === "pay" && /price|pricing/.test(low) && lead === "models"));
  if (lead === "why") return broke(s) ?? said ?? by("visit");
  if (said) return said;
  if (lead === "buyers" || lead === "announce" || lead === "meeting") return by("told") ?? by("found") ?? by("pay");
  if (lead === "money" || lead === "models") return by("pay") ?? main.at(-1);
  if (lead === "traffic") return by("visit");
  if (lead === "retention") return by("stay") ?? main.at(-1);
  if (lead === "build") return by("try") ?? by("ask") ?? by("visit");
  return s.model.path.steps.find((x) => x.id === s.model.holds.step) ?? main[1] ?? main[0];
};
const around = (s: Shelf, step: StepData | undefined): string[] => {
  if (!step) return [];
  const route = s.model.path.steps.filter((x) => x.route === step.route);
  const at = route.findIndex((x) => x.id === step.id);
  const from = Math.max(0, Math.min(at - 1, route.length - 3));
  return route.slice(from, from + 3).map((x) => x.id);
};

// ---- numbers

const stepWords = (x: StepData): string => `${x.label}: ${x.number ? `${count(x.number.value)}${x.number.days === null ? " to date" : ` in ${x.number.days}d`}${x.broke ? `, ${count(x.broke.now)} a day since ${x.broke.day}` : ""}` : "not measured"}`;

const aimFor = (i: Intent, s: Shelf): Aim | null => {
  const pay = s.model.path.steps.find((x) => x.route === "main" && x.role === "pay");
  const visit = s.model.path.steps.find((x) => x.route === "main" && x.role === "visit");
  if (i.aim) {
    const step = i.aim.kind === "people" ? visit : pay;
    // With no step that takes money, what was just said is still the aim: never an older, different one.
    return step ? { ...i.aim, ...(i.recurring ? { says: `${i.aim.says} recurring` } : {}), date: i.by, by: "you", day: null, step: step.id } : null;
  }
  return s.model.path.aim;
};
// Recurring money is worked back from a monthly price only: the one set, or a guess said to be one.
const monthlyPrice = (s: Shelf): Price => {
  const { price, ways } = s.model.path.earns;
  const had = [price, ...ways].find((w) => w && w.per !== "once");
  const guess = Math.max(1, Math.round((price?.amount ?? 120) / 12));
  return had ?? { amount: guess, per: "month", says: `a guess: no monthly price is set, so $${count(guess)} a month is assumed` };
};
export const backOf = (s: Shelf, aim: Aim | null, recurring = false): Backwards | null => (aim ? backwards({ chain: chainOf(s.model.path.steps), aim, price: recurring ? monthlyPrice(s) : s.model.path.earns.price, assumptions: s.model.path.assumptions }) : null);

// The same people, charged different ways, month by month: where one passes another. What nobody knows is
// a handle with no source, and the model says so by leaving `from` off it.
export const waysModel = (s: Shelf, aim: Aim | null): Model | null => {
  const visit = s.model.path.steps.find((x) => x.role === "visit");
  const top = visit?.number ? Math.round((visit.number.value * 30.4) / Math.max(28, visit.number.days ?? 28)) : null;
  const price = s.model.path.earns.price;
  const other = s.model.path.earns.ways.find((w) => w.per !== (price?.per ?? "once"));
  const once = price && price.per === "once" ? price.amount : other && other.per === "once" ? other.amount : null;
  const sub = price && price.per !== "once" ? monthly(price) : other && other.per !== "once" ? monthly(other) : null;
  // What it has never said is what has to be guessed, and it starts where the known price would put it.
  const onceAt = once ?? (sub ? Math.round(sub * 12) : 100);
  const subAt = sub ?? Math.round((onceAt / 12) * 100) / 100;
  const measured = s.model.path.steps.find((x) => x.role === "pay" && x.rate?.enough)?.rate?.value ?? null;
  const goal = aim?.kind === "money" ? aim.perMonth : null;
  // With nothing measured, the share that would have to pay if each paid once: then both are read against it.
  const need = goal && top ? Math.min(100, (goal / onceAt / top) * 100) : 1;
  const share = Math.round((measured !== null ? measured * 100 : need) * 1000) / 1000;
  const inputs: Input[] = [
    { id: "visitors", name: "Visitors a month", value: top ?? 1000, min: 0, max: Math.max(100, (top ?? 1000) * 5), ...(top ? { from: `${visit?.number?.source}, ${count(visit?.number?.value ?? 0)} in ${Math.max(28, visit?.number?.days ?? 28)} days to ${visit?.number?.to}, said as a month` } : {}) },
    { id: "buy", name: "Buy, of every 100", value: share, min: 0, max: Math.max(5, Math.min(100, share * 3)), unit: "%", ...(measured !== null ? { from: "measured" } : {}) },
    { id: "once", name: "Price, paid once", value: onceAt, min: 0, max: onceAt * 3, unit: "$", ...(once ? { from: price && price.per === "once" ? price.says : (other?.says ?? "") } : {}) },
    { id: "sub", name: "Price a month", value: subAt, min: 0, max: Math.max(10, subAt * 3), unit: "$", ...(sub ? { from: price && price.per !== "once" ? price.says : (other?.says ?? "") } : {}) },
    { id: "leave", name: "Leave each month", value: 5, min: 0, max: 30, unit: "%" },
  ];
  const outputs: Output[] = [
    { id: "buyers", name: "New buyers a month", is: "visitors * buy / 100" },
    { id: "paying", name: "Still paying", is: "was.paying * (1 - leave / 100) + buyers" },
    { id: "sold_once", name: "Sold once, a month", is: "buyers * once", unit: "$" },
    { id: "monthly", name: "Paid monthly, a month", is: "paying * sub", unit: "$" },
    { id: "both", name: "Once, then monthly, a month", is: "sold_once + monthly", unit: "$" },
  ];
  return { months: 24, inputs, outputs, ...(goal ? { goal: { out: "monthly", at: goal } } : {}) };
};
export const waysSays = (m: Model, goal: number | null, recurring = false): string[] => {
  const r = run(ready(m));
  const out = ["sold_once", "monthly", "both"].map((id) => {
    const series = r[id] ?? [];
    const reach = goal ? series.findIndex((v) => v >= goal) : -1;
    const name = must(m.outputs.find((o) => o.id === id)).name.replace(", a month", "");
    // One-off sales are never recurring revenue, so they're never said to reach it.
    const against = !goal ? "" : recurring && id !== "monthly" ? (id === "sold_once" ? ", not recurring, so it isn't MRR" : "") : reach >= 0 ? `, reaches $${count(goal)} in month ${reach + 1}` : `, never reaches $${count(goal)}`;
    return `${name}: $${count(series.at(-1) ?? 0)} a month by month ${m.months}${against}.`;
  });
  const [a, b] = [r.sold_once ?? [], r.monthly ?? []];
  const cross = b.findIndex((v, k) => v > (a[k] ?? 0));
  return [...out, cross >= 0 ? `Monthly passes sold-once in month ${cross + 1}.` : "Monthly never passes sold-once in two years."];
};

// Tests that could be run, from what the steps themselves say can be done: the constraint first. Cofork
// says what each would need and what measures it today; it never says what it'll come to.
export const candidatesOf = (s: Shelf, n: number, focus: string | undefined): { options: Option[]; rows: Row[]; cells: NonNullable<Surface["cells"]> } => {
  const steps = [...s.model.path.steps.filter((x) => x.route === "main" || x.role === "told")];
  const rank = (x: StepData) => (x.id === focus ? 0 : x.id === s.model.holds.step ? 1 : x.number ? 2 : 3);
  const order = steps.map((x, k) => ({ x, k })).sort((a, b) => rank(a.x) - rank(b.x) || a.k - b.k).map((o) => o.x);
  // One try at each step before a second at any, so five tries aren't five of one.
  const lists = order.map((x) => x.could.filter((c) => c.act !== "assume-step").map((c) => ({ x, c })));
  const all = [0, 1, 2].flatMap((k) => lists.flatMap((l) => (l[k] ? [l[k]] : []))).slice(0, Math.max(1, Math.min(8, n)));
  const cells: NonNullable<Surface["cells"]> = {};
  const options = all.map(({ x, c }, k) => {
    const id = `t${k + 1}`;
    cells[`${id}.step`] = { value: x.label };
    cells[`${id}.today`] = { value: x.number ? `${count(x.number.value)} (${x.number.source})` : "not measured" };
    cells[`${id}.needs`] = { value: c.act === "connect" ? "Something connected" : c.act === "approve" || c.act === "draft" ? "You send it" : "Your yes" };
    cells[`${id}.read`] = { value: x.number ? "The number at this step" : "Nothing yet: measure it first" };
    return { id, name: clip(c.says, 80), at: address(s.space, "part", x.id) };
  });
  return { options, rows: [{ id: "step", name: "Step" }, { id: "today", name: "Today" }, { id: "needs", name: "Takes" }, { id: "read", name: "Judged by" }], cells };
};

// ---- what's possible

export const possibleFor = (s: Shelf | undefined, selected: Item | null, i: Intent | null, stage: Stage): Possible => {
  const now: Possible["now"] = [];
  const yes: Possible["yes"] = [];
  const missing: Possible["missing"] = [];
  const on = selected?.at ?? (s ? businessAt(s.space) : undefined);
  const also = (act: string, says: string, needs: "nothing" | "yes") => (needs === "nothing" ? now : yes).push({ act, says, ...(on ? { on } : {}) });
  if (selected) {
    for (const c of (selected.can ?? []).filter((x) => !["compare", "transform", "fork"].includes(x.act))) also(c.act, c.label, c.needs);
    also("compare", `Set ${clip(selected.name, 40)} beside something else`, "nothing");
    also("transform", "Turn it into another form: a list, a comparison, numbers to drag, a map", "nothing");
    also("fork", "Lay out several ways at it", "nothing");
    also("direct", `Have an agent work on it, inside today's $${stage.left.toFixed(2)}`, "yes");
  } else if (s) {
    also("assume-step", "Put a guess on anything unmeasured, shown as a guess", "nothing");
    also("expect", "Say what a test should come to; what's measured is set beside it", "nothing");
    also("set-system", "Correct a step or how it earns", "nothing");
    const people = s.people.length;
    const toWrite = s.people.filter((p) => p.state?.id !== "told" && p.state?.id !== "paid").length;
    if (people) yes.push({ act: "work", says: `Draft to ${plural(toWrite, "person", "people")}; you send them` });
    yes.push({ act: "direct", says: `Have an agent research or build it, inside today's $${stage.left.toFixed(2)} of $${stage.daily.toFixed(2)}`, on: businessAt(s.space) });
    if (s.sites.length || s.changes.length) yes.push({ act: "code", says: "Change the product on a branch; you read it before it goes live" });
  }
  if (s) {
    for (const x of s.model.path.steps.filter((y) => y.route === "main" && !y.number)) missing.push({ what: x.connect ?? `A count of “${x.label}”`, opens: `Counts “${x.label}”` });
    if (!s.payments) missing.push({ what: "What takes the money (Stripe, a store, an invoice tool)", opens: "Which step a dollar came from, so spending can be judged" });
    if (i && /\b(ads?|advertis\w+|paid traffic|spend)\b/i.test(i.says)) missing.push({ what: "Ads", opens: "Spending on traffic and reading what it brought" });
    if (i && /\b(email|send|outreach|draft)\b/i.test(i.says)) missing.push({ what: "Your mail (Cofork never sends)", opens: "Marking who was written to as you send" });
  }
  return { now, yes, never: ["Send or post anything, approve its own ask, or write a result nobody measured."], missing: missing.slice(0, 6) };
};

// ---- composing

// Beside the one instrument that answers it, the list of what's still open included.
const SUPPORTING = 4;

interface Made {
  q: QuestionId;
  surface: Surface | null;
  from: Question["from"];
  why: string;
  // Rows of about 80 pixels and columns of 12, when it isn't the lead.
  w?: number;
  h?: number;
  // What has to be read beside it.
  extra?: Surface[];
}

const matchesIn = (s: Shelf, words: string[]): { word: string; items: Item[] }[] =>
  words.flatMap((word) => {
    const w = stem(word);
    if (w.length < 4 || GENERIC.has(word)) return [];
    const items = [...s.facts, ...s.cards, ...s.ideas, ...s.pages, ...s.people, ...s.changes, ...s.copy].filter((t) => wordsOf(`${t.name} ${t.says} ${(t.more ?? []).join(" ")}`).map(stem).includes(w));
    return items.length ? [{ word, items: items.slice(0, 6) }] : [];
  });

const ids = (xs: Item[], n: number) => xs.slice(0, n).map((x) => x.at);
const surface = (id: string, shows: Surface["shows"], name: string, o: Partial<Surface>): Surface => ({ id, shows, name: clip(name, 80), ...o, ...(o.says ? { says: clip(o.says, 300) } : {}) });

const answer = (q: QuestionId, s: Shelf, i: Intent, lead: string, step: StepData | undefined, shelves: Shelf[], many: boolean, every: Shelf[]): Made => {
  const none = (from: Question["from"], why: string): Made => ({ q, surface: null, from, why });
  const here = (surf: Surface, why: string, o: { w?: number; h?: number } = {}): Made => ({ q, surface: surf, from: "here", why, ...o });
  const sys = s.model.path;
  const holds = s.model.holds;
  const aim = aimFor(i, s);
  switch (q) {
    case "stuck":
      return here(surface("system", "system", `How ${s.name} works`, { at: [businessAt(s.space)], says: holds.says }), holds.says, { w: 12, h: 5 });
    case "around": {
      const steps = around(s, step);
      if (!steps.length) return none("connect", "No steps can be read yet.");
      return here(surface("around-step", "system", `Around “${step?.label}”`, { at: [businessAt(s.space)], steps, says: steps.map((id) => stepWords(must(sys.steps.find((x) => x.id === id)))).join(" · ") }), "The step it's about and either side of it.", { w: 12, h: 4 });
    }
    case "would": {
      const back = backOf(s, aim, i.recurring);
      if (!aim) return none("model", "Say what it should come to, in money, buyers or visitors.");
      if (!back?.model) return none("model", back?.says[0] ?? "It can't be worked back yet.");
      return here(surface("would", "model", `What would have to be true: ${clip(aim.says, 40)}`, { model: back.model, says: back.says.at(-1) ?? "" }), back.says.join(" "), { w: 12, h: 7 });
    }
    case "models": {
      if (!s.model.path.earns.price && lead !== "models" && !i.recurring) return none("model", "Nothing says what's charged, so there's nothing to compare yet.");
      const goal = i.aim?.kind === "money" ? i.aim.perMonth : aim?.kind === "money" ? aim.perMonth : null;
      const made = waysModel(s, aim);
      if (!made) return none("model", "Nothing says what's charged.");
      const m: Model = goal ? { ...made, goal: { out: "monthly", at: goal } } : made;
      const says = waysSays(m, goal, i.recurring);
      return here(surface("ways", "model", "Ways of charging, month by month", { model: m, says: says.join(" ") }), says.join(" "), { w: 12, h: 7 });
    }
    case "people": {
      const want = i.aim?.kind === "customers" ? Math.min(100, i.aim.amount) : 30;
      // Those who said it come first.
      const list = [...spoke(s), ...s.people.filter((p) => p.said === false)];
      if (!list.length) return none("research", "Nobody with this problem is on record yet: an agent has to look, inside the day's budget.");
      const shown = list.slice(0, want);
      const why = Object.fromEntries(shown.map((p) => [p.at, clip(p.says, 280)]));
      const said = spoke(s).length;
      const others = list.length - said;
      const how = others ? `${count(list.length)} on file: ${said ? `${count(said)} said they have the problem, in their own words` : "none said it themselves"}; ${count(others)} ${others === 1 ? "is a company, a listing or somebody who hasn't" : "are companies, listings or people who haven't"}.` : `${plural(said, "person", "people")} found, each with what they said.`;
      const asked = i.aim?.kind === "customers" ? i.aim.amount : 0;
      const short = !asked ? "" : asked > said ? ` ${count(asked)} asked for: ${count(asked - said)} short of people who've said it, before anyone says yes.` : ` That covers the ${count(asked)} asked for, before anyone says yes.`;
      return here(surface("people", "list", `Who'd buy from ${s.name}`, { as: "people", at: ids(shown, 100), why, says: `${how}${short}` }), others ? `${count(said)} said it, ${count(others)} more on file.` : `${list.length} found.`, { w: 6, h: 7 });
    }
    case "asked": {
      const told = s.people.filter((p) => ["told", "tried", "paid", "left", "waiting-on-you"].includes(p.state?.id ?? ""));
      if (!told.length) return none("people", s.people.length ? `None of the ${s.people.length} on file is marked as written to, so nobody has answered.` : "Nobody has been asked.");
      return here(surface("asked", "list", "Asked, and what they said", { as: "people", at: ids(told, 30), says: `${count(told.length)} heard from or written to.` }), "What was sent and what came back.", { w: 6, h: 6 });
    }
    case "market": {
      if (!s.hypotheses.length) return none("research", "Nothing on record to reason from: an agent has to read what buyers say, and bring pages for and against.");
      const open = s.hypotheses.filter((h) => value(h, "against") === 0 && value(h, "for") === 0).length;
      return here(surface("market", "proof", "What could be true, for and against", { at: ids(s.hypotheses, 8), says: `${plural(s.hypotheses.length, "claim")} competing${open ? `, ${count(open)} with nothing either way` : ""}.` }), "Each claim with what's for it and against it from this record.", { w: 12, h: 7 });
    }
    case "pages": {
      if (!s.pages.length) return none("connect", "No pages are read: connect search or the site's own counts.");
      const ranked = [...s.pages].sort((a, b) => value(b, "views") + value(b, "clicks") * 10 - (value(a, "views") + value(a, "clicks") * 10));
      return here(surface("pages", "list", "Pages: who arrives, and where they're lost", { at: ids(ranked, 10), as: "rows", says: sys.steps.find((x) => x.role === "visit")?.number?.note ?? "Times shown and clicked, by part of the site." }), "Where people arrive today.", { w: 6, h: 6 });
    }
    case "tried": {
      if (!s.bets.length) {
        if (!s.changes.length) return none("connect", "Nothing has been tried here with a result that can be read.");
        return here(surface("shipped", "list", "What shipped lately, and whether numbers moved", { at: ids(s.changes, 8), says: "No bet with an expected number yet; these are the latest changes." }), "The latest changes and their answers.", { w: 6, h: 5 });
      }
      return here(surface("tried", "compare", "What's been tried, and what came", { at: ids(s.bets, 12), as: "bets", rows: [{ id: "step", name: "Step" }, { id: "expected", name: "Expected" }, { id: "came", name: "Came" }, { id: "spent", name: "Spent" }] }), "Predicted beside what was measured.", { w: 12, h: 6 });
    }
    case "next": {
      const n = i.count ?? (lead === "experiments" ? 5 : 3);
      const c = candidatesOf(s, n, step?.id);
      if (!c.options.length) return none("model", "No step says what could be done at it.");
      return here(surface("next", "compare", `${plural(c.options.length, "test")} ready to try`, { options: c.options, rows: c.rows, cells: c.cells, says: "Nobody has said what any of these will come to. Say it with a range, and the measured number is set beside it." }), "Built from what each step says can be done.", { w: 6, h: 6 });
    }
    case "happened": {
      const b = broke(s);
      const day = i.day ?? b?.broke?.day ?? [...s.breaks].sort((x, y) => (y.day ?? "").localeCompare(x.day ?? ""))[0]?.day ?? null;
      if (!day) return none("connect", "No number has fallen or risen out of its usual range here, so there's no day to look at. Say which day.");
      return here(surface("happened", "list", `Around ${day}`, { as: "timeline", at: [address(s.space, "around", day)], says: "The numbers, what shipped, what else moved, and what that rules in or out." }), b?.broke ? `It fell on ${day}.` : `The day it's about.`, { w: 12, h: 8 });
    }
    case "change": {
      const url = s.sites[0];
      const at = address(s.space, "part", step?.id ?? "visit");
      if (!url && !s.changes.length) return none("code", "No repository or site is connected to change.");
      const note = [
        `## What changes\n${nameOfIt(i)}. Say what visitors will be able to do that they can't now.`,
        `## The step it should move\n${step ? stepWords(step) : "No step can be read yet."}${step && !step.number ? `\nNothing measures it, so nobody could tell whether this worked. To tell: ${step.connect ?? "count it first"}.` : ""}`,
        "## What you expect\nA range for that step, said before it ships.",
        `## What's holding the business back now\n${holds.says}`,
      ].join("\n\n");
      const extra = [surface("the-change", "document", "The change, and how you'd know", { text: note, says: "Write what changes here, and what you expect it to do." })];
      return { q, extra, surface: url ? surface("preview", "preview", `What visitors get now`, { url, at: step ? [at] : [], says: `Change it on a branch and it's shown here beside this. It should move “${step?.label ?? "a step"}”.` }) : surface("change", "list", "What's been changed", { at: ids(s.changes, 8), says: "No live page to preview." }), from: "code", why: `An agent writes it on a branch of the repository; you read the change before it goes live. It's judged on “${step?.label ?? "a step"}”.`, w: 6, h: 6 };
    }
    case "outgoing": {
      if (!s.copy.length) return none("research", "Nothing is drafted. An agent can draft; you send.");
      return here(surface("outgoing", "list", "Drafts to read", { at: ids(s.copy, 12), says: `${plural(s.copy.length, "draft")}, none sent by Cofork: you send.` }), "What would reach someone.", { w: 6, h: 5 });
    }
    case "promised": {
      const words = i.rest.map(stem);
      const named = s.people.filter((p) => wordsOf(p.name).map(stem).some((w) => words.includes(w)));
      const one = named[0];
      if (!one) {
        const who = [...s.people.filter((p) => p.state?.id === "waiting-on-you"), ...spoke(s).filter((p) => p.state?.id !== "waiting-on-you")].slice(0, 6);
        if (!who.length) return none("people", "Nobody is on record to meet. Keep what they said first, and it's here.");
        const text = [`## Who is it with?\nNo name in what you said is on record, so none was picked. Say it with a name. On record for ${s.name}:`, who.map((p) => `- [[${p.at}]]`).join("\n")].join("\n\n");
        return here(surface("brief", "document", "Who is the meeting with?", { text }), "You didn't say with whom, so nobody was picked.", { w: 12, h: 6 });
      }
      // Only what they sent you counts as said to you; what was read about them elsewhere is kept apart.
      const replied = ["waiting-on-you", "tried", "paid", "left"].includes(one.state?.id ?? "");
      const plain = (t: string) => clip(t.replace(/\(?(?:[^,()]+, )?https?:\/\/\S+\)?/g, "").replace(/^(Asked|Said)( since)? [A-Z][a-z]+ \d+[.:]\s*/i, "").replace(/[“”"]/g, "").trim(), 240);
      const lines = [...new Set([one.says, ...(one.more ?? [])].map(plain).filter(Boolean))].slice(0, 5);
      const price = sys.earns.price;
      const text = [
        `## They said to you\n${replied ? `[[${one.at}]] has answered. Their words are on their record.` : "Nothing yet. Nothing on record was sent to you."}`,
        `## What was found about them\n${lines.map((l) => `- ${l}`).join("\n") || "- Nothing beyond the name."}\nFrom [[${one.at}]].`,
        `## What to ask\n- How do you deal with this today, and what did it last cost you?\n- ${price ? `Would you pay $${count(price.amount)}${price.per === "once" ? "" : ` a ${price.per}`}? If not, what would you pay for?` : "What would you pay for this?"}\n- What would have to be true for you to try it this month?`,
      ].join("\n\n");
      return here(surface("brief", "document", `Before you talk to ${one.name}`, { text }), "The person you named.", { w: 12, h: 8 });
    }
    case "where": {
      const set = many ? shelves : [s];
      const systems = set.map((x) => businessAt(x.space));
      return here(surface("where", "compare", "Every business, step by step", { at: systems, says: set.map((x) => `${x.name}: ${x.model.holds.says}`).join(" ") }), "The same steps side by side, to move time and money between.", { w: 12, h: 6 });
    }
    case "leaving": {
      const left = s.people.filter((p) => p.state?.id === "left");
      const stay = sys.steps.find((x) => x.role === "stay");
      if (!left.length) return none("connect", stay ? `Nothing counts “${stay.label}”: ${stay.connect ?? "count who comes back"}. Nobody is on record as leaving.` : "Nobody is on record as leaving, and nothing counts who comes back.");
      return here(surface("leaving", "list", "Who left", { as: "people", at: ids(left, 30) }), "People on record as leaving.", { w: 6, h: 6 });
    }
    case "routes": {
      const options: Option[] = [];
      const cells: NonNullable<Surface["cells"]> = {};
      const goal = i.aim?.kind === "money" ? i.aim.perMonth : null;
      const lines: string[] = [];
      for (const x of every) {
        const price = x.model.path.earns.price;
        const v = x.model.path.steps.find((y) => y.role === "visit")?.number;
        const top = v ? (v.value * 30.4) / Math.max(28, v.days ?? 28) : null;
        const need = price && goal ? goal / monthly(price) : null;
        const share = need !== null && top ? need / top : null;
        const id = x.space;
        options.push({ id, name: x.name, at: businessAt(x.space) });
        cells[`${id}.price`] = { value: price ? `$${count(price.amount)}${price.per === "once" ? "" : ` a ${price.per}`}` : "No price set" };
        cells[`${id}.need`] = { value: need === null ? "Can't say" : price?.per === "once" ? `${count(need)} sales every month (not recurring)` : `${count(need)} paying at once` };
        cells[`${id}.today`] = { value: top === null ? "Not measured" : `${count(top)} visits a month` };
        cells[`${id}.share`] = { value: share === null ? "Can't say" : share > 1 ? `${count(share)} times more than visit` : `${count(share * 100)} of every 100 visitors` };
        cells[`${id}.paid`] = { value: x.payments ? "Counted" : "No payment recorded" };
        if (need !== null) lines.push(`${x.name}: ${count(need)} ${price?.per === "once" ? "sales a month" : "paying"} against ${top === null ? "unmeasured" : count(top)} visits.`);
      }
      const rows: Row[] = [{ id: "price", name: "Price" }, { id: "need", name: "Buyers it takes" }, { id: "today", name: "Arriving today" }, { id: "share", name: "Share that would have to pay", good: "down" }, { id: "paid", name: "Money counted" }];
      return here(surface("routes", "compare", goal ? `What $${count(goal)} a month takes, business by business` : "What each would take", { options, rows, cells, says: lines.join(" ") || "Say an amount to work each one back from it." }), "Each price against who arrives today.", { w: 12, h: 6 });
    }
    case "need": {
      const words = i.rest.map(stem);
      const named = s.people.filter((p) => wordsOf(p.name).map(stem).some((w) => words.includes(w)));
      const who = (named.length ? named : s.people).slice(0, 4);
      const price = sys.earns.price;
      const ask: Partial<Record<Role, string>> = {
        try: "Did you use it? What were you trying to find out?",
        join: "What got in the way of signing up?",
        ask: "What would make you get in touch?",
        pay: price ? `Would you pay $${count(price.amount)}${price.per === "once" ? "" : ` a ${price.per}`}? If not, what would you pay for?` : "What would you pay for this, and what do you pay for today instead?",
        stay: "What would bring you back?",
      };
      const questions = sys.steps.filter((x) => x.route === "main" && !x.number && ask[x.role]).map((x) => `- ${ask[x.role]} (nothing measures “${x.label}”)`);
      const text = [`# What to ask`, who.length ? `## What they've said\n${who.map((p) => `- [[${p.at}]] ${clip(p.says, 200)}`).join("\n")}` : "## Nobody is kept yet", `## What you don't know and they might\n- How do you deal with this today, and what did it last cost you?\n${questions.join("\n")}`].join("\n\n");
      return here(surface("ask", "document", `What to ask ${named[0]?.name ?? "them"}`, { text, says: "Their words, and the questions the gaps in this business raise. Edit it." }), "Built from their words and the unmeasured steps.", { w: 5, h: 7 });
    }
    case "who": {
      const hit = matchesIn(s, i.rest);
      const on = [...new Map(hit.flatMap((h) => h.items).filter((t) => t.kind === "person").map((t) => [t.at, t])).values()];
      if (on.length) return here(surface("who", "list", "On record who might", { as: "people", at: ids(on, 10) }), "Matched by word: read before relying on it.", { w: 6, h: 5 });
      return none("research", "Nobody on record matches. An agent has to look, inside the day's budget, and you write to them.");
    }
    case "write": {
      const price = sys.earns.price;
      const steps = sys.steps.filter((x) => x.route === "main");
      const text = [
        `# ${nameOfIt(i)}`,
        `From what's on record about ${s.name}. Edit it before it goes anywhere; nothing here sends it.`,
        `## How it earns\n${sys.earns.word}${price ? `, $${count(price.amount)}${price.per === "once" ? "" : ` a ${price.per}`}` : ""}.`,
        `## Numbers\n${steps.map((x) => `- ${stepWords(x)}${x.number ? ` (${x.number.source})` : ""}`).join("\n")}`,
        `## What's holding it back\n${holds.says}`,
        ...(s.changes.length ? [`## What shipped\n${s.changes.slice(0, 6).map((c) => `- ${c.day ?? ""} ${clip(c.name, 100)}: ${c.state?.label ?? ""}`).join("\n")}`] : []),
        ...(s.payments ? [] : ["## Not known\nNo payment is recorded, so there's no revenue figure to report."]),
      ].join("\n\n");
      return here(surface("draft", "document", nameOfIt(i), { text, says: "A first pass from measured numbers only." }), "Every number in it is on record.", { w: 12, h: 8 });
    }
    case "costs": {
      const options = shelves.map((x) => ({ id: x.space, name: x.name, at: businessAt(x.space) }));
      const cells: NonNullable<Surface["cells"]> = {};
      for (const x of shelves) {
        cells[`${x.space}.agents`] = { value: `$${x.spent.toFixed(2)}` };
        cells[`${x.space}.money`] = { value: x.payments ? "Counted" : "None recorded" };
      }
      return here(surface("costs", "compare", "What each has cost, thirty days", { options, rows: [{ id: "agents", name: "Agents, 30 days", good: "down" }, { id: "money", name: "Money in" }], cells, says: "Only what agents cost is counted. Hosting, tools and ads aren't connected." }), "Agent spend only.", { w: 6, h: 5 });
    }
    case "records": {
      const hit = matchesIn(s, i.rest);
      if (!hit.length) return none("research", "Nothing on record mentions it.");
      const items = [...new Map(hit.flatMap((h) => h.items).map((t) => [t.at, t])).values()];
      const words = hit.map((h) => `“${h.word}”`).join(", ");
      return here(surface("records", "list", `On record about ${words}`, { at: ids(items, 12), says: `What here already mentions ${words}.` }), "Matched by word.", { w: 6, h: 5 });
    }
  }
};

// What a person or agent is after, said as a heading.
const nameOfIt = (i: Intent): string => clip(i.says.replace(/[.?!]+$/, "").replace(/^./, (c) => c.toUpperCase()), 80);

// What Cofork never does, said instead of a page, with the nearest thing it does.
const refusalOf = (i: Intent, shelves: Shelf[], context: string | null): string | null => {
  if (!i.refuses) return null;
  if (i.refuses === "undo") return "Nothing was undone or removed by saying that. ⌘Z undoes a change in a workspace. A guess is cleared on its step, and a business is removed from its own screen.";
  const meant = meantBy(i.says, shelves).named[0] ?? context;
  const drafts = shelves.filter((s) => !meant || s.space === meant).flatMap((s) => (s.copy.length ? [{ s, n: s.copy.length }] : []));
  const most = [...drafts].sort((a, b) => b.n - a.n)[0];
  return `Cofork never sends, posts, books or buys anything.${most ? ` What's drafted for ${most.s.name} is yours to read and send, in Activity.` : " It can draft words for you to send."}`;
};

// The record's straight answer to a question about money, before anything is drawn.
const paymentAnswer = (i: Intent, chosen: Shelf[], all: boolean): string | null => {
  if (!i.payment) return null;
  const counted = chosen.filter((s) => s.payments);
  if (counted.length) return counted.map((s) => stepWords(must(s.model.path.steps.find((x) => x.role === "pay" && x.number))) + ` (${s.name}).`).join(" ");
  const whom = all || chosen.length !== 1 ? "any business" : (chosen[0] as Shelf).name;
  const one = !all && chosen.length === 1 ? (chosen[0] as Shelf) : null;
  const visit = one?.model.path.steps.find((x) => x.role === "visit")?.number;
  const why = /^why\b/i.test(i.says) ? "so nothing here can show whether anyone bought, or why not" : "so nothing here shows whether anyone has paid";
  return `No payment is counted for ${whom}, ${why}. Connect what takes the money (Stripe, a store, an invoice tool) to count it.${visit ? ` What is counted: ${count(visit.value)} came in ${visit.days ?? "all"} days.` : ""}`;
};

// Recurring money asked for, answered in subscribers: a one-off sale never counts toward it.
const subscribersFor = (s: Shelf, i: Intent, aim: Aim | null): string | null => {
  if (!i.recurring || aim?.kind !== "money" || !aim.perMonth) return null;
  const price = monthlyPrice(s);
  const each = price.per === "year" ? Math.round((price.amount / 12) * 100) / 100 : price.amount;
  if (!each) return null;
  const once = s.model.path.earns.price?.per === "once" ? `A one-time $${count(s.model.path.earns.price.amount)} sale isn't MRR. ` : "";
  const guessed = price.says?.startsWith("a guess") ? " (a guess: no monthly price is set)" : "";
  return `${once}At $${each % 1 ? each.toFixed(2) : count(each)} a month${guessed}, $${count(aim.perMonth)} a month takes ${count(Math.ceil(aim.perMonth / each))} subscribers paying at once.`;
};

export const composeIntent = (i: Intent, shelves: Shelf[], o: { context: string | null; selected?: Item | null; stage: Stage }): Composed => {
  const lead = i.concerns[0]?.id ?? "unread";
  if (!shelves.length) return { intent: i, name: nameOfIt(i), spaces: [], step: null, aim: i.aim?.says ?? null, understood: ["No business is here yet. Give a website, a repository or a sentence."], unread: i.rest, questions: [], surfaces: [], held: [], will: "Nothing to compose yet.", possible: possibleFor(undefined, null, i, o.stage) };
  const refused = refusalOf(i, shelves, o.context);
  if (refused) return { intent: i, name: nameOfIt(i), spaces: [], step: null, aim: null, understood: [refused], unread: [], refuses: refused, questions: [], surfaces: [], held: [], will: "Nothing is made of this.", possible: possibleFor(shelves.find((s) => s.space === o.context), null, i, o.stage) };
  const meant = meantBy(i.says, shelves);
  const { chosen, all } = whose(i, shelves, o.context, lead, meant);
  // Said, never guessed: which words might have meant which business.
  const doubt = !all && meant.unsure[0] ? meant.unsure[0] : null;
  const doubted = doubt ? shelves.filter((s) => doubt.spaces.includes(s.space)).map((s) => s.name) : [];
  const unsure = doubt ? `“${doubt.word}” ${doubted.length > 1 ? `fits ${doubted.slice(0, -1).join(", ")} and ${doubted.at(-1)}` : `might mean ${doubted[0]}`}, so I didn't take a name from it. Say the whole name to switch.` : null;
  // The business the words and steps are read against: of several, the one best placed for what leads.
  const main = all || chosen.length > 1 ? best(chosen.map((c) => c.s), lead, i).s : (chosen[0] as { s: Shelf }).s;
  const step = focusOf(main, i, lead);

  // What every intent is read against even when no word called for it: what's holding it back.
  const asks = new Map(i.questions.map((q) => [q.id, q.weight]));
  const several = all || chosen.length > 1;
  if (several && lead !== "costs") asks.set("where", Math.max(asks.get("where") ?? 0, lead === "budget" ? 12 : 9));
  // Money asked for with no business named: which of them gets there is the first thing to see.
  if (i.aim?.kind === "money" && !o.context && shelves.length > 1 && chosen[0]?.why !== "you named it") asks.set("routes", 11);
  // Money that comes again is compared by ways of charging first.
  if (i.recurring && i.aim?.kind === "money") asks.set("models", 12);
  // Words nothing read still get the step they're about, who on record they could mean, and a try.
  if (i.unread) {
    asks.set("around", 10);
    asks.set("who", 9);
    asks.set("next", 8);
  }
  if (!asks.size) asks.set("stuck", 8);
  // A word no concern read is looked for in the record, and leads when nothing else was understood.
  const read = new Set(main.model.path.steps.flatMap((x) => wordsOf(x.label)).map(stem));
  const names = new Set([...chosen.flatMap((c) => wordsOf(`${c.s.name} ${c.s.space}`)), ...meant.used.flatMap(wordsOf)].map(stem));
  const rest = i.rest.filter((w) => !read.has(stem(w)) && !names.has(stem(w)));
  const hits = matchesIn(main, rest);
  if (hits.length) asks.set("records", 2);
  if (![...asks.keys()].some((q) => q === "stuck" || q === "around" || q === "where" || q === "costs" || q === "write")) asks.set("stuck", 2);

  const made: (Made & { weight: number })[] = [...asks].sort((a, b) => b[1] - a[1]).map(([q, weight]) => ({ ...answer(q, main, i, lead, step, chosen.map((c) => c.s), several, shelves), weight }));
  // One picture of the system: the whole, or the few steps, whichever matters more here.
  const system = made.filter((m) => m.q === "stuck" || m.q === "around").sort((a, b) => b.weight - a.weight);
  const drop = new Set(system.slice(1).map((m) => m.q));
  const kept = made.filter((m) => !drop.has(m.q) || !m.surface);
  let shown = kept.flatMap((m) => (m.surface && !drop.has(m.q) ? [m] : []));
  // Working backwards and the system are the same steps drawn twice, so one of them. The system carries
  // the aim on record; an aim that was only just said is carried by the sum worked back from it.
  const picture = shown.find((m) => m.q === "stuck" || m.q === "around");
  const back = shown.find((m) => m.q === "would");
  if (picture && back) {
    const [said, had] = [aimFor(i, main), main.model.path.aim];
    const same = !!said && !!had && said.kind === had.kind && said.amount === had.amount && said.perMonth === had.perMonth && said.step === had.step;
    const [stays, goes] = same ? [picture, back] : [back, picture];
    const first = Math.min(shown.indexOf(picture), shown.indexOf(back));
    shown = shown.filter((m) => m !== goes && m !== stays);
    shown.splice(first, 0, stays);
  }
  // A second business named beside the first gets its own system, to read one against the other.
  const beside: typeof shown = !all && chosen.length > 1 ? chosen.filter((c) => c.s !== main).slice(0, 3).map((c) => ({ q: "stuck" as const, weight: 1, from: "here" as const, why: "", surface: surface(`system-${c.s.space}`, "system", `How ${c.s.name} works`, { at: [businessAt(c.s.space)], says: c.s.model.holds.says }), w: 6, h: 5 })) : [];
  shown.splice(1, 0, ...beside);

  const filled: Surface[] = shown.flatMap((m, k) => {
    const s = m.surface as Surface;
    // The first is the whole width; after it, each takes the room its kind needs.
    return [{ ...s, w: k === 0 ? 12 : (m.w ?? 6), h: Math.max(k === 0 ? (m.h ?? 6) : 3, m.h ?? 5) }, ...(m.extra ?? []).map((e) => ({ ...e, w: 6, h: 6 }))];
  });
  // Time and money across several: what's next, in order, right under the comparison.
  const at = filled.findIndex((s) => s.id === "where");
  if (at >= 0) {
    const next = lineupOf(chosen.map((c) => c.s.model), { parts: [], shared: 0, budget: { daily: o.stage.daily, left: o.stage.left, by: {}, spent30: {} } }).next;
    if (next.length) filled.splice(at + 1, 0, { ...surface("next-moves", "document", "Where the next one goes", { text: ["# Where the next one goes", ...next.map((m) => `## The next ${m.of}\n${m.says}\n${m.why}`)].join("\n\n"), says: "Worked out from each business's steps; nothing here has been spent." }), w: 12, h: 5 });
  }
  // One instrument answers it, with a few beside. The rest is there when asked for.
  const surfaces = filled.slice(0, SUPPORTING);
  const held = filled.slice(surfaces.length);
  const questions: Question[] = kept.map((m) => ({ id: m.q, asks: QUESTIONS[m.q], weight: m.weight, from: m.from, why: clip(m.why, 400) }));
  if (surfaces.length) surfaces.push({ ...surface("open", "list", "What's still open", { look: { kind: "question", where: [{ field: "intent", is: i.says }, ...(o.context ? [{ field: "in", is: o.context }] : [])], limit: 20 }, says: "Each question this raises, and what answering it takes." }), w: 6, h: 3 });

  const aim = aimFor(i, main);
  const spaces = chosen.map((c) => ({ space: c.s.space, name: c.s.name, why: c.why }));
  const understood = [
    i.concerns.length ? `You're after ${i.concerns.slice(0, 3).map((c) => c.is).join(", and ")}.` : `I couldn't tell what you're after from “${clip(i.says, 80)}”.`,
    all ? `About every business (${chosen.map((c) => c.s.name).join(", ")}).` : `About ${spaces.map((s) => s.name).join(" and ")}${spaces[0]?.why === "you named it" || spaces[0]?.why === "you're in it" ? "" : `: you didn't name one, and ${spaces[0]?.why}. Name another to switch`}.`,
    ...(unsure ? [unsure] : []),
    ...(step && !all ? [`At the step “${step.label}”.`] : []),
    ...(i.aim ? [`Aim: ${i.aim.says}${i.by ? ` by ${i.by}` : ""}.`] : aim && (lead === "money" || lead === "models") ? [`No amount in it, so it's read against “${aim.says}” (${aim.by}).`] : []),
    ...(i.day ? [`The day: ${i.day}.`] : []),
    // A quantity nothing measures is said, so no surface is read as if it showed it.
    ...(i.concerns.some((c) => c.id === "money") && !main.payments ? [`No payment is recorded for ${main.name}, so money itself can't be seen yet: what's here is who arrives and what's charged.`] : []),
  ];
  // Making, writing or finding something: the words left over are what it's about, not words missed.
  const its = ["build", "writing", "outside", "hire", "raising"].includes(lead) || i.count !== null;
  const unread = its ? [] : rest.filter((w) => !hits.some((h) => h.word === w));
  const need = questions.filter((q) => q.from !== "here");
  const missed = i.unread && unread.length ? `Cofork didn't read “${unread.join(", ")}”, so this is what's on record around it${step ? `, at “${step.label}”` : ""}. ${surfaces.some((x) => x.id === "who") ? "" : "Nobody on file mentions those words. "}`.trim() : null;
  const paid = paymentAnswer(i, chosen.map((c) => c.s), all);
  const straight = paid ?? subscribersFor(main, i, aim) ?? missed;
  return {
    ...(straight ? { answer: straight } : {}),
    ...(paid ? { payment: true } : {}),
    intent: i,
    name: nameOfIt(i),
    spaces,
    step: step ? { space: main.space, id: step.id, label: step.label } : null,
    aim: aim?.says ?? null,
    understood: [...understood, ...(unread.length ? [`Not read: ${unread.join(", ")}.`] : [])],
    unread,
    ...(unsure ? { unsure } : {}),
    questions,
    surfaces,
    held,
    will: surfaces.length ? `Enter keeps it: ${plural(surfaces.length, "surface")} filled from what's here now. Nothing runs and nothing goes out.${need.length ? ` ${plural(need.length, "question")} ${need.length === 1 ? "needs" : "need"} more than what's here.` : ""}` : "Nothing here answers it yet. Say it another way, or hand it to an agent.",
    possible: possibleFor(main, o.selected ?? null, i, o.stage),
  };
};

// The whole of it for whoever will do the work, small: what was understood, the system, what's open and
// how each is answered, what came of what was tried, what may be done, and what's on screen.
export const briefingOf = (c: Composed, shelves: Shelf[]): string[] => {
  const mine = shelves.filter((s) => c.spaces.some((x) => x.space === s.space));
  const out: string[] = [...c.understood];
  for (const s of mine.slice(0, c.spaces.length > 2 ? 4 : 2)) {
    const sys = s.model.path;
  const holds = s.model.holds;
    out.push(`${s.name} [${businessAt(s.space)}] earns: ${sys.earns.word}${sys.earns.price ? ` ${sys.earns.price.says}` : ""}. Constraint: ${holds.says}${holds.wouldTell ? ` Would tell: ${holds.wouldTell}` : ""}`);
    const route = (r: string) => sys.steps.filter((x) => x.route === r).map(stepWords).join(" > ");
    out.push(`Steps (28d to ${sys.window?.to ?? "?"}): ${route("main")}${sys.steps.some((x) => x.route === "reach") ? ` | reach: ${route("reach")}` : ""}`);
    if (mine.length <= 2) {
      const tried = s.bets.slice(0, 4).map((b) => `${clip(b.name, 60)}: ${b.values?.find((v) => v.id === "came")?.value ?? b.state?.label ?? "no result"}`);
      out.push(`Tried: ${tried.length ? `${tried.join(" · ")}${s.bets.length > 4 ? ` (+${s.bets.length - 4})` : ""}` : "nothing with a readable result"}.`);
    }
  }
  out.push(`Open: ${c.questions.map((q) => `${q.asks} [${q.from}${q.from === "here" ? "" : `: ${clip(q.why, 110)}`}]`).join(" | ")}`);
  if (c.surfaces.length) out.push(`On screen: ${c.surfaces.map((s) => `${s.id} (${s.shows}${s.as ? `/${s.as}` : ""}) “${s.name}”`).join(", ")}.`);
  out.push(`Free now: ${c.possible.now.map((x) => x.act).join(", ") || "look"}. Needs their yes: ${c.possible.yes.map((x) => `${x.act} (${x.says})`).join("; ") || "nothing"}. Never: ${c.possible.never.join(" ")}`);
  if (c.possible.missing.length) out.push(`Not connected: ${c.possible.missing.map((m) => `${m.what} (would open: ${m.opens})`).join("; ")}.`);
  out.push(`To keep it: want "intend" with this text. To change it: want "arrange" on that workspace. Guesses: "assume-step"; aims: "aim"; bets: "expect".`);
  return out;
};
