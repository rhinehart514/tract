// A business's working system (docs/specs/business-lab.md): the steps by which a stranger becomes money
// and stays, in that business's own words, with each step's real number or the gap where one should be.
// Which steps it has is worked out from how it earns, and a person or agent may say otherwise. Nothing
// here writes a number: every one is counted from a source, or it says it isn't measured. Pure.

import { addDays, daysFrom, shortDay } from "./dates.ts";
import { between } from "./growth.ts";

export const SHAPES = ["subscription", "one-off", "services", "marketplace", "ads", "free", "tool", "unsaid"] as const;
export type Shape = (typeof SHAPES)[number];
export const SHAPE_WORD: Record<Shape, string> = {
  subscription: "Paid again every month or year",
  "one-off": "One-time purchase",
  services: "Work sold job by job",
  marketplace: "A cut of what others sell to each other",
  ads: "Free to use, paid for by ads or sponsors",
  free: "Free to use, nobody pays yet",
  tool: "A developer tool",
  unsaid: "How it earns isn't said anywhere",
};
export const ROLES = ["shown", "visit", "try", "join", "ask", "pay", "stay", "found", "told", "answered", "list"] as const;
export type Role = (typeof ROLES)[number];

export interface Price {
  amount: number;
  // "once", "month", "year".
  per: "once" | "month" | "year";
  // The words it was read from.
  says: string;
}
export interface Card {
  kind: string;
  label: string;
  note: string;
}
export interface Words {
  offer: string;
  price: string;
  promise: string;
  audiences: string[];
  claims: string[];
}

// ---- how it earns

const MONEY = /([$€£])\s?(\d[\d,]*(?:\.\d+)?)\s*(?:(?:\/|a |an |per |every )\s*(month|mo\b|year|yr\b|install|job|visit|booking|hour|week))?/gi;
export const pricesIn = (text: string): Price[] => {
  const out: Price[] = [];
  for (const m of text.matchAll(MONEY)) {
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 20);
    // Money that comes back to the buyer isn't a price.
    if (/(refund|credit|discount|save|saves)\s*$/i.test(before) || /^\s*(back|off|total|refund)/i.test(after)) continue;
    const amount = Number((m[2] ?? "").replace(/,/g, ""));
    if (!(amount > 0)) continue;
    const unit = (m[3] ?? "").toLowerCase();
    const per = unit.startsWith("mo") ? "month" : unit.startsWith("y") ? "year" : "once";
    const from = text.slice(0, m.index).split(/(?<=[.;:])\s/).pop() ?? "";
    out.push({ amount, per, says: `${from}${m[0]}`.trim().slice(-80) });
  }
  return out;
};
export const monthly = (p: Price): number => (p.per === "year" ? p.amount / 12 : p.amount);

const said = (w: Words) => [w.offer, w.price, w.promise].join(" ");
export interface Earns {
  shape: Shape;
  // Why it was read that way, in the words it was read from.
  because: string;
  price: Price | null;
  // Other ways it says it's paid, after the first.
  ways: Price[];
  // A free way in beside the paid one.
  freeToo: boolean;
}
export const earnsOf = (w: Words): Earns => {
  const offer = said(w);
  const prices = pricesIn(`${w.price}. ${w.offer}`);
  const all = `${offer} ${w.claims.join(" ")}`;
  const audiences = w.audiences.join(" ");
  const price = prices[0] ?? null;
  const ways = prices.slice(1);
  const freeToo = /\bfree\b|\bfree trial\b|no account/i.test(offer);
  const to = (shape: Shape, because: string): Earns => ({ shape, because, price, ways, freeToo });
  const tool = /\b(command[- ]line|\bCLI\b|npm|SDK|API key|open[- ]source|coding agent|developer tool|runs on your (own )?(computer|machine))\b/i.exec(offer)?.[0];
  if (tool && /developer|engineer|programmer|builder|founders? who/i.test(audiences + " " + w.promise)) return to("tool", `It says “${tool}” and sells to developers`);
  const market = /\b(commission|take rate|marketplace|buyers? and sellers?|per booking|on each sale|% of (each|every))\b/i.exec(all)?.[0];
  if (market) return to("marketplace", `It says “${market}”`);
  const ads = /\b(ad[- ]supported|advertis\w+|sponsors?(hips?)?|ads)\b/i.exec(all)?.[0];
  if (ads && !price) return to("ads", `It's free and says “${ads}”`);
  if (price && price.per !== "once") return to("subscription", `It charges ${price.says}`);
  const job = /\b(per (job|visit|project|session|engagement)|by the hour|hourly|get a quote|free estimate|our (team|crew)|we (come|install|fix|clean|do the))\b/i.exec(offer)?.[0];
  if (job) return to("services", `It says “${job}”`);
  if (price) return to("one-off", `It charges ${price.says}`);
  if (/\bfree\b|nobody pays/i.test(offer + " " + audiences)) return to("free", "It's free and no price is set");
  return to("unsaid", "No price or way of being paid is written down");
};

// ---- the steps

export interface StepDef {
  id: string;
  role: Role;
  // "main" or a second way in that joins it.
  route: string;
  label: string;
  // Why it's there: "worked out", or who said it.
  by: string;
}
const clean = (s: string) => s.replace(/\([^)]*\)/g, "").replace(/,\s*(no account|free)\b.*$/i, "").replace(/\s+/g, " ").replace(/[\s:,.]+$/, "").trim();
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const TOOL = /\b(estimator|calculator|checker|quiz|generator|planner|simulator|map|scanner|grader)\b/i;
// The business's own words for a step, from what it has put on its map.
const toolCard = (cards: Card[]) => cards.find((c) => c.kind === "surface" && TOOL.test(c.label));
const useCard = (cards: Card[]) => cards.find((c) => c.kind === "conversion" && /^(print|use|uses|make|try|run|create|download|search|browse|book a demo|play)\b/i.test(c.label) && !/\$/.test(c.label));
const startCard = (cards: Card[]) => cards.find((c) => c.kind === "conversion" && /^(start|subscribe|upgrade|get|go|unlock)\b/i.test(c.label));
const askCard = (cards: Card[]) => cards.find((c) => c.kind === "conversion" && /\b(contact|call|book|request|quote|enquir|inquir|apply|demo)/i.test(c.label) && !/partner|claim/i.test(c.label));
const toolName = (c: Card) => clean(c.label).replace(/^free\s+/i, "").replace(/^the\s+/i, "");

export interface Way {
  people: boolean;
}
export const stepsFor = (earns: Earns, cards: Card[], people: boolean): StepDef[] => {
  const main: [string, Role, string][] = [["shown", "shown", "Shown in search"], ["visit", "visit", "Clicked through"]];
  const tool = toolCard(cards);
  const use = useCard(cards);
  const tried = tool ? `Used the ${toolName(tool)}` : use ? cap(clean(use.label)) : null;
  const price = earns.price;
  const money = price ? `$${price.amount.toLocaleString("en-US")}${price.per === "once" ? "" : ` a ${price.per}`}` : "";
  const add = (id: string, role: Role, label: string) => main.push([id, role, label]);
  switch (earns.shape) {
    case "subscription": {
      if (earns.freeToo || tried) add("try", "try", tried ?? "Used it for free");
      const start = startCard(cards);
      if (start) add("start", "ask", `Pressed ${clean(start.label).split(",")[0]}`);
      add("pay", "pay", money ? `Paid ${money}` : "Paid");
      add("stay", "stay", price?.per === "year" ? "Renewed" : "Still paying a month later");
      break;
    }
    case "one-off": {
      if (tried) add("try", "try", tried);
      const ask = askCard(cards);
      if (ask) add("ask", "ask", cap(clean(ask.label)));
      add("pay", "pay", money ? `Paid ${money}` : "Bought");
      const again = earns.ways.find((w) => w.per !== "once");
      if (again) add("stay", "stay", `Paid $${again.amount.toLocaleString("en-US")} a ${again.per} after`);
      break;
    }
    case "services": {
      if (tried) add("try", "try", tried);
      const ask = askCard(cards);
      add("ask", "ask", ask ? cap(clean(ask.label)) : "Asked for a quote");
      add("pay", "pay", money ? `Booked and paid ${money}` : "Booked and paid");
      add("stay", "stay", "Came back for another job");
      break;
    }
    case "marketplace": {
      add("join", "join", "Signed up");
      add("pay", "pay", "Bought from a seller");
      add("stay", "stay", "Bought again");
      break;
    }
    case "ads": {
      add("try", "try", tried ?? "Used it");
      add("stay", "stay", "Came back");
      add("pay", "pay", "Earned from ads");
      break;
    }
    case "free": {
      add("try", "try", tried ?? "Used it");
      add("stay", "stay", "Came back");
      break;
    }
    case "tool": {
      add("join", "join", "Installed it");
      add("try", "try", tried ?? "Got a first result");
      add("stay", "stay", "Still using it");
      if (price) add("pay", "pay", money ? `Paid ${money}` : "Paid");
      break;
    }
    case "unsaid": {
      if (tried) add("try", "try", tried);
      add("ask", "ask", "Asked for something");
      add("pay", "pay", "Paid");
    }
  }
  const out: StepDef[] = main.map(([id, role, label]) => ({ id, role, route: "main", label: earns.shape === "tool" && id === "shown" ? "Found it in search" : label, by: "worked out" }));
  if (earns.shape === "marketplace")
    for (const [id, role, label] of [["sellers", "found", "Sellers found"], ["invited", "told", "Asked to list"], ["listed", "list", "Listed something"]] as const) out.push({ id, role, route: "sellers", label, by: "worked out" });
  if (people)
    for (const [id, role, label] of [["found", "found", "Found with the problem"], ["told", "told", "Written to"], ["answered", "answered", "Answered"]] as const) out.push({ id, role, route: "reach", label, by: "worked out" });
  return out;
};
// What a person, then an agent, said differently. Later in the list wins, so pass agents first.
export interface SetStep {
  id: string;
  label?: string | undefined;
  role?: Role | undefined;
  drop?: boolean | undefined;
  after?: string | undefined;
  metric?: string | undefined;
}
export const corrected = (steps: StepDef[], said: { steps: SetStep[]; by: string }[]): { steps: StepDef[]; metrics: Map<string, string> } => {
  let out = [...steps];
  const metrics = new Map<string, string>();
  for (const s of said)
    for (const x of s.steps) {
      const i = out.findIndex((y) => y.id === x.id);
      const had = out[i];
      if (x.drop) {
        if (had) out.splice(i, 1);
        continue;
      }
      const next: StepDef = had ? { ...had, ...(x.label ? { label: x.label } : {}), ...(x.role ? { role: x.role } : {}), by: s.by } : { id: x.id, role: x.role ?? "try", route: "main", label: x.label ?? x.id, by: s.by };
      if (had) out[i] = next;
      else {
        const at = x.after ? out.findIndex((y) => y.id === x.after) : -1;
        out = at < 0 ? [...out, next] : [...out.slice(0, at + 1), next, ...out.slice(at + 1)];
      }
      if (x.metric) metrics.set(x.id, x.metric);
    }
  return { steps: out, metrics };
};

// ---- the numbers

export interface Series {
  source: string;
  metric: string;
  days: [string, number | null][];
  through: string;
}
export interface Result {
  kind: string;
  value: number;
  currency: string | null;
  day: string;
  source: string;
  event: string | null;
}
// What Tract itself holds about people it found: counted to date, not over a window.
export interface Reach {
  found: number;
  // Of those, the ones who said it themselves. Left out, all of them did.
  said?: number | undefined;
  told: number;
  answered: number;
  tried: number;
  paid: number;
  drafts: number;
  since: string | null;
}
export interface Count {
  // On the step of people found: how many of them said it themselves.
  said?: number | undefined;
  value: number;
  // Over which days; null: everything to date.
  from: string | null;
  to: string;
  days: number | null;
  source: string;
  // Days it's behind today.
  old: number;
  note?: string;
}
export interface Week {
  from: string;
  value: number;
  days: number;
  // What was changed that week. It happened around then; it isn't called the cause.
  changes?: string[] | undefined;
}
export interface Numbered {
  number: Count | null;
  // Why there's none, and what would have to be connected for one.
  missing: string | null;
  connect: string | null;
  weeks: Week[];
  // Where this number is read from, so two businesses can be told apart or compared.
  kind: string | null;
}

export const WINDOW = 28;
const sourceWord = (s: Series) => (s.source === "Google search" ? "Google search" : s.source);
const sumIn = (days: [string, number | null][], from: string, to: string): { value: number; read: number } => {
  let value = 0;
  let read = 0;
  for (const [d, v] of days)
    if (d >= from && d <= to && v !== null) {
      value += v;
      read++;
    }
  return { value: Math.round(value * 100) / 100, read };
};
const weeksOf = (days: [string, number | null][], to: string, n = 8): Week[] => {
  const out: Week[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const end = addDays(to, -7 * i);
    const { value, read } = sumIn(days, addDays(end, -6), end);
    if (read) out.push({ from: addDays(end, -6), value, days: read });
  }
  return out;
};

const METRIC: Partial<Record<Role, RegExp>> = {
  visit: /^(visits|visitors|sessions|users|unique visitors)$/i,
  try: /(sign[- ]?ups?|trials?|uses|used)/i,
  join: /(installs?|downloads?|sign[- ]?ups?|registrations?)/i,
  ask: /(leads?|enquir|inquir|contacts?|requests?)/i,
  pay: /(payments?|orders?|purchases?|sales)/i,
};
const KINDS: Partial<Record<Role, string[]>> = {
  visit: ["visit"],
  try: ["signup", "install"],
  join: ["install", "signup"],
  ask: ["call", "booking"],
  pay: ["payment", "donation"],
  list: ["listing"],
};
const CONNECT: Record<Role, string> = {
  shown: "Search Console for its site",
  visit: "site analytics (Vercel, PostHog or Plausible), or Search Console",
  try: "an event counted on the page where it happens",
  join: "package downloads or an install event",
  ask: "the form or inbox they arrive in",
  pay: "Stripe (or whatever takes the money)",
  stay: "Stripe cancellations, or returning visitors in analytics",
  found: "finding people for it here",
  told: "marking what you send as sent",
  answered: "replies tied to what was sent",
  list: "the listings in the product's own database",
};
export interface Sources {
  // Its sites: none means there's nothing to search for or visit yet.
  sites?: number | undefined;
  // What the person has noted about what's already counted somewhere else.
  notes?: string[] | undefined;
  series: Series[];
  results: Result[];
  reach: Reach | null;
  // The last day anything was read: the window every step is counted over ends there.
  through: string;
  today: string;
  // What a step was bound to by name, by someone.
  metrics: Map<string, string>;
}
const reachNote = (r: Reach): string => {
  const said = r.said ?? r.found;
  if (said >= r.found) return "people found who said they have the problem";
  const rest = r.found - said;
  return `${said ? `${said.toLocaleString("en-US")} said they have the problem themselves` : "none said it themselves"}; the other ${rest.toLocaleString("en-US")} are companies, listings or people who haven't`;
};
// Google's AI answers are counted apart and never added in.
const aiNote = (s: Sources, metric: "views" | "clicks"): string => {
  const ai = s.series.find((x) => x.source === "Google AI answers" && x.metric === metric);
  if (!ai) return "";
  const to = ai.through < s.through ? ai.through : s.through;
  const { value, read } = sumIn(ai.days, addDays(to, -(WINDOW - 1)), to);
  return read ? `. Google's AI answers counted ${value.toLocaleString("en-US")} more, apart` : "";
};
export const searchSeries = (s: Series[], metric: "views" | "clicks") => s.find((x) => x.source === "Google search" && x.metric === metric);
export const numberFor = (step: StepDef, s: Sources): Numbered => {
  const gap = (missing: string): Numbered => ({ number: null, missing, connect: CONNECT[step.role], weeks: [], kind: null });
  const counted = (series: Series, note?: string): Numbered => {
    const to = series.through < s.through ? series.through : s.through;
    const from = addDays(to, -(WINDOW - 1));
    const { value, read } = sumIn(series.days, from, to);
    if (!read) return gap(`${sourceWord(series)} has no days read since ${shortDay(from)}`);
    return { number: { value, from, to, days: read, source: `${sourceWord(series)} ${series.metric}`, old: Math.max(0, daysFrom(to, s.today)), ...(note ? { note } : {}) }, missing: null, connect: null, weeks: weeksOf(series.days, to), kind: `${series.source}:${series.metric}` };
  };
  if (s.reach) {
    const held: Partial<Record<Role, [number, string]>> = { found: [s.reach.found, reachNote(s.reach)], told: [s.reach.told, "of them sent something, as marked here"], answered: [s.reach.answered, "of them who answered"] };
    const h = step.route === "reach" ? held[step.role] : undefined;
    if (h) return { number: { value: h[0], from: null, to: s.today, days: null, source: "people kept here", old: 0, note: h[1], ...(step.role === "found" ? { said: s.reach.said ?? s.reach.found } : {}) }, missing: null, connect: null, weeks: [], kind: `here:${step.role}` };
  }
  if (step.route === "reach") return gap("Nobody has been looked for yet");
  const bound = s.metrics.get(step.id);
  if (bound) {
    const series = s.series.find((x) => x.metric.toLowerCase() === bound.toLowerCase() || `${x.source} ${x.metric}`.toLowerCase() === bound.toLowerCase());
    if (series) return counted(series);
    return gap(`Nothing has been read yet under “${bound}”`);
  }
  if (step.role === "shown") {
    const x = searchSeries(s.series, "views");
    if (!x) return s.sites === 0 ? { ...gap("It has no website here"), connect: "its site, or its package's download count" } : gap("Its search results aren't read");
    return counted(x, `times it appeared in search results, not people${aiNote(s, "views")}`);
  }
  const re = METRIC[step.role];
  const named = re ? s.series.find((x) => x.source !== "Google search" && x.source !== "Google AI answers" && re.test(x.metric)) : undefined;
  if (named) return counted(named);
  const kinds = KINDS[step.role];
  const mine = kinds ? s.results.filter((r) => kinds.includes(r.kind)) : [];
  if (mine.length) {
    // A source that has ever reported this kind has counted the window: none in it is a real zero.
    const from = addDays(s.through, -(WINDOW - 1));
    const inside = mine.filter((r) => r.day >= from && r.day <= s.through);
    const value = inside.reduce((n, r) => n + (r.currency ? 1 : r.value), 0);
    const by = [...new Set(mine.map((r) => r.source))].join(", ");
    return { number: { value, from, to: s.through, days: WINDOW, source: `${by}, as recorded`, old: Math.max(0, daysFrom(s.through, s.today)) }, missing: null, connect: null, weeks: [], kind: `result:${step.role}` };
  }
  if (step.role === "visit") {
    const x = searchSeries(s.series, "clicks");
    if (x) return counted(x, `from Google search only, other ways in aren't read${aiNote(s, "clicks")}`);
  }
  const counts = s.notes?.map((n) => /only the (.+?) (?:click )?is counted(?:[^(]*\(([\w.-]+)\))?/i.exec(n)).find((m) => m && step.label.toLowerCase().includes((m[1] ?? "").toLowerCase()));
  if (counts) return { ...gap(`Your note says it's counted${counts[2] ? ` as ${counts[2]}` : ""}, but that has never been read here`), connect: `${counts[2] ?? "that click"} from your analytics` };
  return gap(step.role === "visit" ? "Nobody reads who arrives" : `Nothing records ${step.role === "pay" ? "any payment" : step.role === "stay" ? "who comes back" : "this"}`);
};

export interface Rate {
  to: string;
  // The share that went on: count of the next over count of this one.
  value: number;
  top: number;
  of: number;
  low: number;
  high: number;
  // Enough for the share to mean something.
  enough: boolean;
  // Two sources, so not the same people followed through.
  loose: boolean;
  weeks: { from: string; value: number; of: number; changes?: string[] | undefined }[];
}
export const ENOUGH_OF = 30;
export const ENOUGH_TOP = 5;
// Null when either end is unmeasured, or the two can't be set against each other.
export const rateOf = (a: StepDef & Numbered, b: StepDef & Numbered): Rate | null => {
  const x = a.number;
  const y = b.number;
  if (!x || !y || !x.value || y.value > x.value) return null;
  if ((x.from === null) !== (y.from === null) || x.to !== y.to) return null;
  const [low, high] = between(y.value, x.value);
  const weeks = a.weeks.flatMap((w) => {
    const v = b.weeks.find((z) => z.from === w.from);
    return v && w.value ? [{ from: w.from, value: v.value / w.value, of: w.value, ...(w.changes ? { changes: w.changes } : {}) }] : [];
  });
  return { to: b.id, value: y.value / x.value, top: y.value, of: x.value, low, high, enough: x.value >= ENOUGH_OF && (y.value >= ENOUGH_TOP || x.value >= ENOUGH_OF * 4), loose: a.kind?.split(":")[0] !== b.kind?.split(":")[0], weeks };
};
export const percent = (r: number): string => (r >= 0.1 ? `${Math.round(r * 100)} in 100` : r >= 0.01 ? `${Math.round(r * 1000) / 10} in 100` : r > 0 ? `1 in ${Math.round(1 / r).toLocaleString("en-US")}` : "none");
export const count = (n: number): string => (Math.abs(n) >= 10 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
