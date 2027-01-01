// What the channel draws, worked out from a system: each step's count at one 28-day pace, what's
// assumed, what an aim needs, and the same for a past week. No number is made here that the system
// doesn't hold; where one is only paced or guessed it says which. Pure.

import { count, percent } from "../../../../src/core/system.ts";
import type { Acting, Experiment, StepData, SystemData } from "../../../../src/core/systemread.ts";
import { backwards, type Backwards } from "../../../../src/core/systemaim.ts";
import { chainOf } from "../../../../src/core/systemread.ts";
import { shortDay } from "../../../../src/core/dates.ts";

export const PACE = 28;
const MONTH = 30.4;

export type Is = "measured" | "assumed" | "dark" | "unkept";
export interface Station {
  step: StepData;
  id: string;
  label: string;
  is: Is;
  // Thickness is worked from this, at a 28-day pace. Null: nothing to size it by.
  size: number | null;
  // What's said under the name, and the small line under that.
  number: string | null;
  unit: string;
  // Before it broke, at the same pace: drawn as a ghost.
  was: number | null;
  wasSays: string | null;
  // Whether what's said about before is a fall.
  fell?: boolean;
  // What the aim needs here, at the same pace.
  need: number | null;
  needSays: string | null;
  acting: Acting[];
}
export type From = "measured" | "assumed" | "needed" | "unknown";
export interface Link {
  // The step it leads into.
  into: string;
  from: From;
  share: number | null;
  says: string;
  // Can be dragged: it isn't measured and an aim hangs on it.
  drag: boolean;
}
export interface View {
  stations: Station[];
  links: (Link | null)[];
  // The other way in (people found, written to, answered), with where it joins the main one.
  side: { stations: Station[]; joins: string | null } | null;
  back: Backwards | null;
  // The biggest count the scale has to hold, not counting what's being dragged.
  domain: number;
  experiments: Experiment[];
  week: string | null;
}

export const paceOf = (s: StepData): number | null => {
  const c = s.number;
  if (!c) return null;
  if (s.broke) return s.broke.now * PACE;
  if (c.days === null || c.from === null) return c.value;
  return c.value;
};
const backOf = (d: SystemData, set: Record<string, number>): Backwards | null => (d.aim ? backwards({ chain: chainOf(d.steps), aim: d.aim, price: d.earns.price, assumptions: d.assumptions }, set) : null);

const stationOf = (s: StepData): Station => {
  const c = s.number;
  const toDate = c !== null && c.days === null;
  const base = { step: s, id: s.id, label: s.label, was: null as number | null, wasSays: null as string | null, need: null as number | null, needSays: null as string | null, acting: s.acting };
  if (c) {
    const unit = toDate ? "to date" : `in ${PACE} days`;
    if (s.broke) return { ...base, is: "measured", size: s.broke.now * PACE, number: count(c.value), unit, fell: true, was: s.broke.before * PACE, wasSays: `${count(s.broke.now)} a day since ${shortDay(s.broke.day)}, was ${count(s.broke.before)} a day in the two weeks before` };
    return { ...base, is: "measured", size: c.value, number: count(c.value), unit };
  }
  return { ...base, is: "dark", size: null, number: null, unit: "" };
};

const whose = (by: string | undefined) => (!by ? "A" : by.toLowerCase() === "you" ? "Your" : `${by}'s`);

// A guess about a step nobody measures, carried forward from the step before when that has a count.
const guessed = (stations: Station[], d: SystemData, set: Record<string, number>): void => {
  stations.forEach((st, i) => {
    const prev = stations[i - 1];
    if (st.is !== "dark" || !prev || prev.size === null) return;
    const dragged = set[st.id];
    const a = [...d.assumptions].filter((x) => x.what === st.id).sort((x, y) => Number(x.person) - Number(y.person)).at(-1);
    const v = dragged ?? a?.value;
    if (v === undefined) return;
    st.is = "assumed";
    st.size = prev.size * v;
    st.number = `≈ ${count(st.size)}`;
    st.unit = dragged !== undefined ? "if that share holds" : `${whose(a?.by)} guess`;
  });
};

const linksOf = (stations: Station[], d: SystemData, back: Backwards | null, set: Record<string, number>): (Link | null)[] =>
  stations.map((st, i): Link | null => {
    if (i === 0) return null;
    const rate = st.step.rate;
    const h = back?.handles.find((x) => x.id === `r_${st.id}`);
    const dragged = set[st.id];
    if (rate?.enough && dragged === undefined) return { into: st.id, from: "measured", share: rate.value, says: `${count(rate.top)} of ${count(rate.of)}${rate.loose ? ", counted two ways" : ""}`, drag: false };
    const a = [...d.assumptions].filter((x) => x.what === st.id).sort((x, y) => Number(x.person) - Number(y.person)).at(-1);
    if (h && h.from !== "measured") return { into: st.id, from: h.from, share: h.from === "unknown" ? null : h.value, says: h.says, drag: true };
    if (a) return { into: st.id, from: "assumed", share: a.value, says: `${whose(a.by)} guess${a.why ? `: ${a.why}` : ""}`, drag: false };
    if (rate) return { into: st.id, from: "measured", share: rate.value, says: `${count(rate.top)} of ${count(rate.of)}, too few to mean much`, drag: false };
    return { into: st.id, from: "unknown", share: null, says: st.step.rateMissing ?? "Nobody knows this yet.", drag: false };
  });

const needs = (stations: Station[], d: SystemData, back: Backwards | null): void => {
  if (!back) return;
  for (const st of stations) {
    const row = back.rows.find((r) => r.step === st.id);
    if (row?.required === null || row?.required === undefined) continue;
    st.need = (row.required * PACE) / MONTH;
    // Said a month, the way the sums say it, and only where it's more than what's there.
    st.needSays = st.id === d.aim?.step || row.gap === null || row.gap > 0.05 ? count(row.required) : null;
  }
};

// Every week there's a count for, oldest first, with what was changed in it.
export const weeksIn = (d: SystemData): { from: string; changes: string[] }[] => {
  const all = new Map<string, Set<string>>();
  for (const s of d.steps)
    for (const w of s.weeks) {
      const had = all.get(w.from) ?? new Set<string>();
      for (const c of w.changes ?? []) had.add(c);
      all.set(w.from, had);
    }
  return [...all].sort(([a], [b]) => (a < b ? -1 : 1)).map(([from, c]) => ({ from, changes: [...c] }));
};

export const viewOf = (d: SystemData, o: { week?: string | null; set?: Record<string, number>; only?: string[] | undefined } = {}): View => {
  const week = o.week ?? null;
  const set = o.set ?? {};
  const mainSteps = d.steps.filter((s) => s.route === "main" && (!o.only || o.only.includes(s.id)));
  const reach = d.steps.filter((s) => s.route === "reach" && (!o.only || o.only.includes(s.id)));
  const tried = d.experiments.filter((e) => e.ended?.keep !== false);
  const experiments = o.only ? tried.filter((e) => o.only?.includes(e.step)) : tried;

  if (week) {
    const stations = mainSteps.map((s): Station => {
      const w = s.weeks.find((x) => x.from === week);
      const base = { ...stationOf(s), was: null, wasSays: null, acting: [] };
      if (!w) return { ...base, is: "unkept", size: null, number: null, unit: s.number ? "not kept by week" : "" };
      const was = s.weeks[s.weeks.indexOf(w) - 1];
      const per = w.value / w.days;
      const before = was ? was.value / was.days : null;
      const fell = before !== null && per < before * 0.7;
      return { ...base, is: "measured", size: per * PACE, number: count(w.value), unit: w.days < 7 ? `that week, ${w.days} days read` : "that week", was: fell && before !== null ? before * PACE : null, wasSays: was ? `${count(was.value)} the week before` : null, fell };
    });
    const links = stations.map((st, i): Link | null => {
      if (i === 0) return null;
      const w = st.step.rate?.weeks.find((x) => x.from === week);
      return w ? { into: st.id, from: "measured", share: w.value, says: `of ${count(w.of)} that week`, drag: false } : { into: st.id, from: "unknown", share: null, says: "Not known for that week.", drag: false };
    });
    const domain = Math.max(1000, ...d.steps.flatMap((s) => [paceOf(s) ?? 0, ...s.weeks.map((w) => (w.value / w.days) * PACE)]));
    return { stations, links, side: null, back: null, domain, experiments: [], week };
  }

  const still = backOf(d, {});
  const back = Object.keys(set).length ? backOf(d, set) : still;
  const stations = mainSteps.map((s) => stationOf(s));
  guessed(stations, d, set);
  needs(stations, d, back);
  const links = linksOf(stations, d, back, set);
  const side = reach.length ? { stations: reach.map((s) => stationOf(s)), joins: (mainSteps.find((s) => s.role === "try" || s.role === "ask" || s.role === "join") ?? mainSteps.at(-1))?.id ?? null } : null;
  // The scale is set by what's there and what the aim first asked, so dragging doesn't rescale under the hand.
  // A thousand at least, so nine of something never fills the channel.
  const domain = Math.max(
    1000,
    ...d.steps.flatMap((s) => [s.number?.value ?? 0, s.broke ? s.broke.before * PACE : 0]),
    ...(still?.rows ?? []).map((r) => ((r.required ?? 0) * PACE) / MONTH),
  );
  return { stations, links, side, back, domain, experiments, week };
};

// What's being tried, one branch a step however many bets are on it: together they span from the lowest
// anyone expected to the highest.
export const betsOn = (list: Experiment[]) =>
  [...new Set(list.map((x) => x.step))].map((step) => {
    const bets = list.filter((x) => x.step === step);
    const back = bets.flatMap((x) => (x.came ? [x.came.value] : []));
    return { step, bets, low: Math.min(...bets.map((x) => x.low)), high: Math.max(...bets.map((x) => x.high)), came: back.length ? Math.max(...back) : null, back: back.length };
  });

export const shareWords = (l: Link): string => (l.share === null ? "?" : l.share >= 0.1 ? `${Math.round(l.share * 100)}%` : l.share >= 0.01 ? `${Math.round(l.share * 1000) / 10}%` : `${Math.round(l.share * 10_000) / 100}%`);
export const sharePlain = percent;

// Days and big numbers inside a sentence somebody else wrote, said the way the rest are.
export const readable = (s: string) => s.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => shortDay(d)).replace(/(?<![-\d$]|[A-Z][a-z]{2} \d{1,2}, )\b\d{4,}\b(?!-)/g, (n) => Number(n).toLocaleString("en-US"));

// Where a number came from, in lines.
export const sourceOf = (s: StepData): string[] => {
  const c = s.number;
  if (!c) return [s.missing ?? "Not measured", ...(s.connect ? [`Would take: ${s.connect}`] : [])];
  return [
    c.source,
    c.from === null ? `Counted to date, as of ${shortDay(c.to)}` : `${shortDay(c.from)} to ${shortDay(c.to)}, ${c.days} of ${PACE} days read`,
    c.old <= 0 ? "Read today" : `Ends ${c.old} ${c.old === 1 ? "day" : "days"} ago`,
    ...(c.note ? [c.note.charAt(0).toUpperCase() + c.note.slice(1)] : []),
  ];
};
