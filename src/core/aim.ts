// What would have to be true (docs/adr/0061): from an aim, the number needed at every step,
// which of them are known and which can be dragged, the gap, and what the answer hangs on. Built on
// model.ts, so the app recomputes it while somebody drags, with the same code an agent reads. Pure.

import { must } from "./must.ts";
import { daysFrom } from "./dates.ts";
import { ready, run, solve, sways, type Input, type Model, type Output } from "./model.ts";
import { count, percent } from "./numbers.ts";
import { monthly, type Count, type Price, type Rate, type StepDef } from "./steps.ts";

export interface Aim {
  kind: "money" | "customers" | "people" | "other";
  // A month: money, buyers or people. Zero for "other".
  perMonth: number;
  // As it was said.
  amount: number;
  says: string;
  by: string;
  day: string | null;
  // The day it's meant by.
  date: string | null;
  // Which step's number is the aim.
  step: string | null;
}
const num = (s: string, k: string | undefined) => Number(s.replace(/,/g, "")) * (k?.toLowerCase() === "k" ? 1000 : k?.toLowerCase() === "m" ? 1_000_000 : 1);
const MONTH = 30.4;
export const parseAim = (text: string, date: string | null, today: string): Omit<Aim, "by" | "day" | "step"> => {
  const says = text.trim();
  const out = (kind: Aim["kind"], amount: number, perMonth: number) => ({ kind, amount, perMonth: Math.round(perMonth * 100) / 100, says, date });
  const spread = (n: number, per: string | undefined) => {
    if (per === "week") return (n * MONTH) / 7;
    if (per === "month") return n;
    if (date) return (n * MONTH) / Math.max(1, daysFrom(today, date));
    return n;
  };
  const money = /[$€£]\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m\b)?\s*(mrr|arr|(?:\/|a |per |in )?\s*(?:month|mo\b|year|yr\b))?/i.exec(says) ?? /(\d[\d,]*(?:\.\d+)?)\s?(k|m\b)?\s*(mrr|arr)/i.exec(says);
  if (money) {
    const year = /arr|year|yr/i.test(money[3] ?? "");
    const amount = num(money[1] ?? "0", money[2]);
    return out("money", amount, year ? amount / 12 : amount);
  }
  const buyers = /(\d[\d,]*(?:\.\d+)?)\s?(k\b)?\s*(?:(?!(?:days?|weeks?|months?|years?|hours?|to|of|an?)\b)[a-z-]+\s+)?(?:paying\s+)?(customers?|subscribers?|kits?(?:\s+sold)?|sales?|orders?|buyers?|who (?:must )?pay)/i.exec(says) ?? /(\d[\d,]*)\s?(k\b)?\s+paying/i.exec(says);
  if (buyers) {
    const amount = num(buyers[1] ?? "0", buyers[2]);
    return out("customers", amount, spread(amount, /(a|per|each)\s+month|monthly/i.test(says) ? "month" : undefined));
  }
  const people = /(\d[\d,]*(?:\.\d+)?)\s?(k\b|m\b)?\s*(weekly|monthly|daily)?\s*(visitors|people|users|visits|sign[- ]?ups|readers)/i.exec(says);
  if (people) {
    const amount = num(people[1] ?? "0", people[2]);
    const per = /weekly|a week|per week/i.test(says) ? "week" : /monthly|a month|per month|next month/i.test(says) ? "month" : undefined;
    return out("people", amount, spread(amount, per));
  }
  return out("other", 0, 0);
};

// What someone says a number is, when nothing measures it. Always shown as assumed, with who and why.
export interface Assumption {
  // A step's id (the share that reaches it from the one before), or "price", "churn", "top".
  what: string;
  value: number;
  low: number;
  high: number;
  by: string;
  person: boolean;
  day: string;
  why: string;
}
export interface Chain {
  step: StepDef;
  number: Count | null;
  // The share that reaches this step from the one before it.
  rate: Rate | null;
}
export type Provenance = "measured" | "assumed" | "needed" | "unknown";
export interface Row {
  step: string;
  label: string;
  // Per month.
  required: number | null;
  today: number | null;
  // How much more it takes than today. Null when today isn't measured.
  gap: number | null;
  rate: number | null;
  rateFrom: Provenance;
}
export interface Handle {
  id: string;
  name: string;
  value: number;
  low: number;
  high: number;
  from: Provenance;
  says: string;
}
export interface Backwards {
  aim: Aim;
  rows: Row[];
  handles: Handle[];
  model: Model | null;
  // The share of the first measured step that has to reach the aim's step: no assumption in it.
  needed: { from: string; share: number; of: number; need: number } | null;
  sensitive: { id: string; name: string; says: string } | null;
  says: string[];
}
const UNKNOWN_LOW = 0.001;
export interface Inputs {
  chain: Chain[];
  aim: Aim;
  price: Price | null;
  assumptions: Assumption[];
}
const best = (list: Assumption[], what: string): Assumption | undefined => [...list].filter((a) => a.what === what).sort((a, b) => Number(a.person) - Number(b.person)).at(-1);
// A count over its window, or to date, as a month's worth.
export const perMonthOf = (c: Count | null): number | null => (c === null ? null : c.days === null || c.from === null ? null : (c.value * MONTH) / Math.max(1, c.days < 28 ? 28 : c.days));

export const backwards = (i: Inputs, set: Record<string, number> = {}): Backwards | null => {
  const { aim, chain } = i;
  if (aim.kind === "other" || !aim.step) return null;
  const end = chain.findIndex((c) => c.step.id === aim.step);
  if (end < 0) return null;
  const path = chain.slice(0, end + 1);
  const first = path.findIndex((c) => perMonthOf(c.number) !== null);
  const money = aim.kind === "money";
  const sub = money && i.price !== null && i.price.per !== "once";
  const priceAssumed = best(i.assumptions, "price");
  const price = set.price ?? priceAssumed?.value ?? (i.price ? monthly(i.price) : null);
  const churnAssumed = best(i.assumptions, "churn");
  const churn = set.churn ?? churnAssumed?.value ?? null;
  const says: string[] = [];
  if (money && price === null) return { aim, rows: [], handles: [], model: null, needed: null, sensitive: null, says: ["No price is set, so money can't be worked back from. Say what it would cost."] };

  // How many have to reach the aim's step in a month.
  let target = aim.perMonth;
  if (money && price) {
    const on = aim.perMonth / price;
    if (!sub) target = on;
    else target = churn && churn > 0 ? (on * churn) / (1 - (1 - churn) ** 12) : on / 12;
    says.push(sub ? `$${count(aim.perMonth)} a month is ${count(on)} paying at $${count(price)} a month${churn === null ? ". To have that many in a year, before anyone leaves" : `, and with ${percent(churn)} leaving each month, to have that many in a year`} takes ${count(target)} new ones a month.` : `$${count(aim.perMonth)} a month is ${count(target)} sales a month at $${count(price)}.`);
  } else if (aim.date && aim.kind === "customers") says.push(`${count(aim.amount)} by ${aim.date} is ${count(target)} a month.`);
  else if (aim.kind === "people" && aim.perMonth !== aim.amount && !/week/i.test(aim.says)) says.push(`${count(aim.amount)} is ${count(target)} a month.`);

  let lead = first;
  while (lead >= 0 && lead + 1 < path.length && lead < end && perMonthOf(must(path[lead + 1]).number) !== null) lead++;
  const from = lead < 0 ? 0 : lead;
  const top = lead < 0 ? null : (perMonthOf(path[lead]?.number ?? null) as number);
  const links = path.slice(from + 1);
  // The share into each step: measured, or someone's, or nothing yet.
  const known = links.map((c) => {
    const m = c.rate && c.rate.enough ? c.rate : null;
    const a = best(i.assumptions, c.step.id);
    const s = set[c.step.id];
    if (s !== undefined) return { v: s, low: UNKNOWN_LOW, high: 1, from: "assumed" as Provenance, says: "dragged" };
    if (m) return { v: m.value, low: m.low, high: m.high, from: "measured" as Provenance, says: `${m.top.toLocaleString("en-US")} of ${m.of.toLocaleString("en-US")}` };
    if (a) return { v: a.value, low: a.low, high: a.high, from: "assumed" as Provenance, says: `${a.by} assumes it${a.why ? `: ${a.why}` : ""}` };
    return null;
  });
  const unknown = known.filter((k) => !k).length;
  const product = known.reduce((n, k) => n * (k ? k.v : 1), 1);
  let needed: Backwards["needed"] = null;
  let split = 1;
  if (top !== null && top > 0) {
    needed = { from: must(path[from]).step.id, share: target / top, of: top, need: target };
    const each = unknown ? (target / (top * product)) ** (1 / unknown) : 1;
    split = Number.isFinite(each) ? Math.min(1, each) : 1;
  }
  const rates = links.map((c, k): { id: string; name: string; value: number; low: number; high: number; from: Provenance; says: string } => {
    const had = known[k];
    if (had) return { id: c.step.id, name: `Reaching “${c.step.label}”`, value: had.v, low: had.low, high: had.high, from: had.from, says: had.says };
    return { id: c.step.id, name: `Reaching “${c.step.label}”`, value: split, low: UNKNOWN_LOW, high: 1, from: top === null ? "unknown" : "needed", says: top === null ? "nothing measures it" : "what it would have to be, split evenly over what isn't measured" };
  });

  // Backwards from the aim, and today beside it.
  const rows: Row[] = [];
  let need: number | null = target;
  for (let k = path.length - 1; k >= 0; k--) {
    const c = must(path[k]);
    const r = k > from ? rates[k - from - 1] : undefined;
    const today = perMonthOf(c.number);
    rows.unshift({ step: c.step.id, label: c.step.label, required: k < from ? null : need, today, gap: today === null || need === null || k < from ? null : Math.max(0, need - today), rate: r?.value ?? null, rateFrom: r?.from ?? (c.number ? "measured" : "unknown") });
    need = need === null || !r || r.from === "unknown" || !r.value ? null : need / r.value;
  }

  // The same thing forward, for dragging.
  const inputs: Input[] = [
    { id: "top", name: `${must(path[from]).step.label} a month`, value: set.top ?? top ?? target, ...(top === null ? {} : { from: must(must(path[from]).number).source, min: top, max: Math.max(top * 2, target * 2) }) },
    ...rates.map((r): Input => ({ id: `r_${r.id}`, name: r.name, value: r.value, min: r.low, max: r.high, ...(r.from === "measured" ? { from: r.says } : {}) })),
  ];
  const outputs: Output[] = [];
  let prev = "top";
  for (const r of rates) {
    outputs.push({ id: `n_${r.id}`, name: r.name, is: `${prev} * r_${r.id}` });
    prev = `n_${r.id}`;
  }
  if (money && price !== null) {
    inputs.push({ id: "price", name: "Price a month", value: price, min: price / 2, max: price * 2, ...(i.price && !priceAssumed ? { from: i.price.says } : {}), unit: "$" });
    if (sub) {
      inputs.push({ id: "churn", name: "Share who leave each month", value: churn ?? 0, min: 0, max: churn === null ? 0.2 : Math.min(1, churn * 2), ...(churnAssumed ? { from: churnAssumed.why || churnAssumed.by } : {}) });
      outputs.push({ id: "subs", name: "Paying", is: `was.subs * (1 - churn) + ${prev}` }, { id: "money", name: "Money a month", is: "subs * price", unit: "$" });
    } else outputs.push({ id: "money", name: "Money a month", is: `${prev} * price`, unit: "$" });
  }
  if (!outputs.length) outputs.push({ id: "n", name: must(path[end]).step.label, is: "top" });
  const out = money ? "money" : must(outputs.at(-1)).id;
  const model: Model = { months: sub ? 12 : 1, inputs, outputs, goal: { out, at: money ? aim.perMonth : target } };

  // What the answer hangs on: the number that could move it most among those nobody has measured.
  let sensitive: Backwards["sensitive"] = null;
  const open = inputs.filter((x) => x.id !== "top" && !x.from);
  if (open.length) {
    const r = ready(model);
    const moved = sways(r).filter((x) => open.some((y) => y.id === x.id));
    const swing = (x: (typeof moved)[number]) => Math.abs(x.high - x.low);
    const widest = Math.max(0, ...moved.map(swing));
    const tied = moved.filter((x) => swing(x) >= widest * 0.99);
    const order = tied.length > 1 ? inputs.filter((x) => tied.some((t) => t.id === x.id))[0] : inputs.find((x) => x.id === tied[0]?.id);
    if (order) {
      const to = solve(r, order.id);
      const because = tied.length > 1 ? "The unmeasured ones are equally unknown, so measure the first of them." : "It's the one that could move the answer most.";
      sensitive = { id: order.id.replace(/^r_/, ""), name: order.name, says: `${order.name}: ${because}${to !== null && order.id.startsWith("r_") && to <= 1 && to > 0 && unknown <= 1 ? ` With the rest as they are, the aim needs ${percent(to)}.` : ""}` };
    }
  }

  // Said from the last step measured, never from an earlier one: what gets this far is what's there to work with.
  const weekly = aim.kind === "people" && /weekly|a week|per week/i.test(aim.says);
  const per = weekly ? "a week" : "a month";
  const shown = (n: number) => count(weekly ? (n * 7) / MONTH : n);
  const goalStep = must(path[end]);
  const goalNow = perMonthOf(goalStep.number);
  if (goalNow !== null) says.push(`Today about ${shown(goalNow)} ${per} get to “${goalStep.step.label}” (${must(goalStep.number).source}); the aim needs ${shown(target)}${goalNow >= target ? ": it's there." : `: ${count(target / Math.max(goalNow, 0.1))} times as many.`}`);
  else if (needed && top !== null) {
    const startName = must(path[from]).step.label;
    if (needed.share > 1) says.push(`It takes at least ${shown(target)} ${per} at “${startName}”, even if every one of them went all the way: there are ${shown(top)}.`);
    else says.push(`About ${shown(top)} ${per} get to “${startName}”. ${shown(target)} ${per} at “${goalStep.step.label}” means ${percent(needed.share)} of them have to go all the way. Nothing between is measured, so whether they do is unknown.`);
  } else says.push(`Nothing on the way to “${goalStep.step.label}” is measured, so only the aim itself is known: ${shown(target)} ${per}.`);
  if (!money && !i.price && aim.kind !== "people") says.push("No price is set.");
  const provenance = (x: Input): Provenance => {
    if (x.id === "top") return top === null ? "needed" : "measured";
    if (x.id === "price") return x.from ? "measured" : "assumed";
    if (x.id === "churn") return churnAssumed ? "assumed" : "unknown";
    return rates.find((r) => `r_${r.id}` === x.id)?.from ?? "unknown";
  };
  return { aim, rows, handles: inputs.map((x) => ({ id: x.id, name: x.name, value: x.value, low: x.min ?? x.value, high: x.max ?? x.value, from: provenance(x), says: x.from ?? rates.find((r) => `r_${r.id}` === x.id)?.says ?? "" })), model, needed, sensitive, says };
};
// The model run at what's in its handles, for a test or a client that only wants the end.
export const endOf = (b: Backwards, set: Record<string, number> = {}): number | null => {
  if (!b.model) return null;
  const ran = run(ready(b.model), set);
  return ran[must(b.model.goal).out]?.at(-1) ?? null;
};

// ---- what an experiment on a step could be worth

export interface Worth {
  // The end of the system a month, as a range: buyers, or people where nobody pays.
  low: number | null;
  high: number | null;
  unit: string;
  money: [number, number] | null;
  // How many times as much reaches the end, against how it is now.
  times: [number, number] | null;
  says: string;
}
// `range`: where the share into `step` might land, as two shares of 0 to 1.
export const worthOf = (chain: Chain[], step: string, range: [number, number], price: Price | null, assumptions: Assumption[]): Worth => {
  const at = chain.findIndex((c) => c.step.id === step);
  const [lo, hi] = range[0] <= range[1] ? range : [range[1], range[0]];
  const no = (says: string, times: [number, number] | null = null): Worth => ({ low: null, high: null, unit: "", money: null, times, says });
  if (at <= 0) return no("It isn't a share between two steps.");
  const share = (k: number): number | null => {
    const c = must(chain[k]);
    if (c.rate?.enough) return c.rate.value;
    return best(assumptions, c.step.id)?.value ?? null;
  };
  const now = share(at);
  const times: [number, number] | null = now ? [lo / now, hi / now] : null;
  const end = chain.length - 1;
  let first = -1;
  for (let k = 0; k < at; k++) if (perMonthOf(must(chain[k]).number) !== null) first = k;
  const missing: string[] = [];
  let into = first < 0 ? null : (perMonthOf(must(chain[first]).number) as number);
  if (first < 0) missing.push("how many get to the start");
  let after = 1;
  for (let k = Math.max(first, 0) + 1; k <= end; k++) {
    if (k === at) continue;
    const s = share(k);
    if (s === null) missing.push(`how many reach “${must(chain[k]).step.label}”`);
    else if (k < at) into = into === null ? null : into * s;
    else after *= s;
  }
  const last = must(chain[end]).step.label.toLowerCase();
  if (into === null || missing.length) return no(`${times ? `If it lands there, ${times[0].toFixed(1)} to ${times[1].toFixed(1)} times as many reach “${last}”. ` : ""}How many that is can't be said until ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} measured or assumed.`, times);
  const [low, high] = [into * lo * after, into * hi * after];
  const paying = must(chain[end]).step.role === "pay" || must(chain[end]).step.role === "stay";
  const money: [number, number] | null = price && paying ? [low * monthly(price), high * monthly(price)] : null;
  return { low, high, unit: "a month", money, times, says: `${count(low)} to ${count(high)} a month reach “${last}”${money ? `, $${count(money[0])} to $${count(money[1])}` : ""}.${chain.some((c, k) => k > first && k !== at && !c.rate?.enough) ? " It rests on assumed numbers." : ""}` };
};
