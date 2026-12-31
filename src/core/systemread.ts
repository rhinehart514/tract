// A business's system put together, with the one step that holds it back and why (docs/specs/business-lab.md).
// Worked out here by plain code from what's measured; nobody writes it. Where it can't tell, it says what
// would. No benchmark is used: only the business's own numbers and what its aim asks. Pure.

import { must } from "./must.ts";
import { addDays, shortDay } from "./dates.ts";
import { backwards, parseAim, perMonthOf, worthOf, type Aim, type Assumption, type Backwards, type Chain, type Worth } from "./systemaim.ts";
import { corrected, count, earnsOf, numberFor, percent, rateOf, SHAPE_WORD, SHAPES, stepsFor, WINDOW, type Card, type Earns, type Numbered, type Price, type Rate, type Result, type Series, type SetStep, type Shape, type StepDef, type Words, type Reach } from "./system.ts";

export interface Acting {
  is: "page" | "change" | "channel" | "offer" | "copy" | "version" | "idea" | "person" | "waiting" | "flow" | "experiment";
  at: string;
  name: string;
  says: string;
}
export interface Could {
  act: string;
  says: string;
}
export interface Fell {
  kind: string;
  day: string;
  before: number;
  after: number;
  // The parts of the site it was in, biggest first.
  where?: { name: string; before: number; after: number }[] | undefined;
}
export interface Broke {
  day: string;
  before: number;
  // A day since.
  now: number;
  where?: { name: string; before: number; after: number }[] | undefined;
}
export interface StepData extends StepDef, Numbered {
  state: "measured" | "dark" | "broke";
  // Share of the step before that reached this one.
  rate: Rate | null;
  // Why there's no share, when both ends aren't just unmeasured.
  rateMissing: string | null;
  broke: Broke | null;
  acting: Acting[];
  could: Could[];
}
export interface Constraint {
  step: string;
  is: "broke" | "volume" | "dark" | "weak" | "unknown";
  says: string;
  why: string[];
  wouldTell: string | null;
  // Other things that are true and hold it back, each on its step.
  also: { step: string; says: string }[];
}
export interface Experiment {
  at: string;
  step: string;
  what: string;
  by: string;
  day: string;
  until: string | null;
  // The share into the step it expects, as two shares.
  low: number;
  high: number;
  came: { value: number; top: number; of: number } | null;
  cameSays: string;
  worth: Worth;
  // The piece of work doing it, when an agent was asked.
  work: string | null;
  // Over, by somebody's say: kept going, or stopped. Whether it helped is only ever read from the numbers.
  ended: { keep: boolean; why: string; by: string } | null;
}
export interface SystemData {
  space: string;
  name: string;
  earns: Earns & { by: string; word: string };
  window: { from: string; to: string } | null;
  steps: StepData[];
  aim: Aim | null;
  // An aim somebody said that no step's number counts.
  otherAim: string | null;
  back: Backwards | null;
  constraint: Constraint;
  experiments: Experiment[];
  assumptions: Assumption[];
  // What the person has noted about what isn't counted.
  notes: string[];
}

export interface SetSystem {
  earns?: Shape | undefined;
  price?: number | undefined;
  per?: "once" | "month" | "year" | undefined;
  steps?: SetStep[] | undefined;
  by: string;
  person: boolean;
  day: string;
}
export interface SaidAim {
  says: string;
  date: string | null;
  by: string;
  person: boolean;
  day: string | null;
}
export interface SaidExperiment {
  at: string;
  step: string;
  what: string;
  low: number;
  high: number;
  until: string | null;
  by: string;
  day: string;
  work?: string | null | undefined;
  ended?: Experiment["ended"] | undefined;
}
export interface SystemFacts {
  space: string;
  name: string;
  today: string;
  words: Words;
  cards: Card[];
  series: Series[];
  results: Result[];
  reach: Reach | null;
  // People kept here, when the reader may see them.
  fell: Fell[];
  acting: Record<string, Acting[]>;
  sets: SetSystem[];
  aims: SaidAim[];
  assumptions: Assumption[];
  experiments: SaidExperiment[];
  // What the bet says has to be true, in the person's words.
  betSays?: string | undefined;
  // How many websites, and changes made in the last 60 days.
  sites?: number | undefined;
  changes?: number | undefined;
  // What was changed, and when.
  moves?: { day: string; says: string }[] | undefined;
  // Where its visitors came from, in sentences.
  from?: string[] | undefined;
}

const through = (f: SystemFacts): string => f.series.map((s) => s.through).sort().at(-1) ?? f.results.map((r) => r.day).sort().at(-1) ?? f.today;

const RECENT = 21;
const STILL_DOWN = 0.7;
const brokeOf = (f: SystemFacts, kind: string | null): Broke | null => {
  if (!kind) return null;
  const [source, metric] = kind.split(":");
  const shift = [...f.fell].filter((x) => x.kind === kind && x.after < x.before * STILL_DOWN && x.day >= addDays(f.today, -RECENT)).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
  const series = f.series.find((s) => s.source === source && s.metric === metric);
  if (!shift || !series) return null;
  // Still down over the days since; the number said is the shift's own, so a fall reads the same everywhere.
  const since = series.days.filter(([d, v]) => d >= shift.day && v !== null).map(([, v]) => v as number);
  const now = since.length ? since.reduce((a, b) => a + b, 0) / since.length : shift.after;
  return now < shift.before * STILL_DOWN ? { day: shift.day, before: shift.before, now: shift.after, where: shift.where } : null;
};

// The step after a break, from its own days: a small number can fall to nothing without being called a break.
const since = (f: SystemFacts, kind: string | null, day: string): { before: number; now: number; days: number } | null => {
  const [source, metric] = (kind ?? "").split(":");
  const series = f.series.find((s) => s.source === source && s.metric === metric);
  if (!series) return null;
  const mean = (from: string, to: string) => {
    const xs = series.days.filter(([d, v]) => d >= from && d <= to && v !== null).map(([, v]) => v as number);
    return xs.length ? { mean: xs.reduce((a, b) => a + b, 0) / xs.length, n: xs.length } : null;
  };
  const before = mean(addDays(day, -14), addDays(day, -1));
  const after = mean(day, f.today);
  return before && after ? { before: Math.round(before.mean * 10) / 10, now: Math.round(after.mean * 10) / 10, days: after.n } : null;
};
const fellBy = (b: Broke) => Math.round((1 - b.now / b.before) * 100);
const low = (s: string) => `“${s}”`;
const and = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const per28 = (s: StepData): string => (s.number ? `${count(s.number.value)}${s.number.days === null ? " to date" : ` in ${WINDOW} days to ${shortDay(s.number.to)}`}` : "not measured");

// The one step that holds the rest back toward the aim.
export interface Known {
  betSays?: string | undefined;
  notes?: string[] | undefined;
  changes?: number | undefined;
  // Where the people at the last measured step came from, in sentences.
  from?: string[] | undefined;
}
export const constraintOf = (steps: StepData[], aim: Aim | null, back: Backwards | null, known: Known = {}): Constraint => {
  const main = steps.filter((s) => s.route === "main");
  const reach = steps.filter((s) => s.route === "reach");
  const kept = reach.find((s) => s.role === "found")?.number;
  const found = kept?.value ?? 0;
  const said = kept?.said ?? found;
  const told = reach.find((s) => s.role === "told");
  const also: Constraint["also"] = [];
  const measured = main.filter((s) => s.number);
  const last = measured.at(-1);
  const goalAt = aim?.step ? main.findIndex((s) => s.id === aim.step) : main.length - 1;
  const goal = main[goalAt < 0 ? main.length - 1 : goalAt];

  const waiting = found > 0 && told && told.number?.value === 0 ? { step: told.id, says: said >= found ? `${count(found)} people who said they have this problem have been found here and none is marked as written to.` : `${said ? `${count(said)} people who said they have this problem and ${count(found - said)} others are` : `${count(found)} are`} on file here, and none is marked as written to.` } : null;
  if (waiting) also.push(waiting);
  const stay = main.find((s) => s.role === "stay");
  if (stay && !stay.number && /come(s)? back|return|every week|again|renew|stay/i.test(known.betSays ?? "")) also.push({ step: stay.id, says: `Your test is that “${known.betSays}”, and nothing counts who comes back.` });
  const noted = known.notes?.[0] ? [`You've noted: ${known.notes[0].length > 260 ? `${known.notes[0].slice(0, 259)}…` : known.notes[0]}`] : [];

  const broke = main.find((s) => s.broke);
  const pick = (c: Omit<Constraint, "also">): Constraint => ({ ...c, also: also.filter((a) => a.step !== c.step || !c.says.includes(a.says)).slice(0, 3) });
  if (broke?.broke) {
    const b = broke.broke;
    const unit = broke.kind?.split(":")[1] ?? "";
    const next = main[main.indexOf(broke) + 1];
    const gone = next?.broke ?? null;
    const google = broke.kind === "Google search:views";
    return pick({
      step: broke.id,
      is: "broke",
      says: gone && next ? `${google ? `Google mostly stopped showing it on ${shortDay(b.day)}` : `${low(broke.label)} fell on ${shortDay(b.day)}`}: ${google ? low(broke.label) : "it"} is down ${fellBy(b)}% and ${low(next.label)} went from ${count(gone.before)} to ${count(gone.now)} a day.` : `${low(broke.label)} fell ${fellBy(b)}% on ${shortDay(b.day)} and hasn't come back.`,
      why: [`About ${count(b.before)} ${unit} a day before, ${count(b.now)} a day since (${broke.number?.source ?? ""}).`, ...(b.where?.length ? [`Mostly in ${b.where.slice(0, 3).map((w) => `${w.name} (${count(w.before)} to ${count(w.after)} a day)`).join(", ")}.`] : []), ...(gone && next ? [`${low(next.label)}: about ${count(gone.before)} a day in the two weeks before, ${count(gone.now)} since (${next.number?.source ?? ""}). Only a few days are in, and Google can still revise the latest ones.`] : next?.number ? [`${low(next.label)} hasn't followed yet: ${per28(next)}.`] : []), ...(aim ? [`It feeds “${aim.says}”. ${back?.says.at(-1) ?? ""}`] : [])],
      wouldTell: "Which pages and searches lost it: the same days read by page and by query.",
    });
  }
  if (!last) {
    const first = must(main[0]);
    return pick({
      step: first.id,
      is: "dark",
      says: "Nothing about it is measured.",
      why: [`Not even how many find it: ${first.missing?.toLowerCase() ?? "nothing reads it"}.`, ...(known.changes ? [`${count(known.changes)} changes were made in 60 days and none of them can be judged.`] : []), ...(aim ? [`So there's no telling how far “${aim.says}” is.`] : []), ...noted],
      wouldTell: `Connect ${first.connect ?? "a source"}.`,
    });
  }
  if (back?.needed && back.needed.share > 1 && goal && measured.length) {
    const first = must(main.find((s) => s.id === must(back.needed).from));
    return pick({ step: first.id, is: "volume", says: `Too few get to ${low(first.label)} for the aim, even if every one of them went all the way.`, why: [...back.says, ...(first.number?.note ? [`${first.number.source}: ${first.number.note}.`] : [])], wouldTell: null });
  }
  const dark = main.slice(main.indexOf(last) + 1).filter((s) => !s.number);
  const gap = dark[0];
  if (gap && (goalAt < 0 || main.indexOf(gap) <= goalAt)) {
    const share = back?.needed && back.needed.share <= 1 && back.needed.from !== aim?.step ? back.needed.share : null;
    const n = perMonthOf(last.number) ?? 0;
    if (n > 0 && n < 100) also.push({ step: last.id, says: `Only ${per28(last)} at ${low(last.label)}: even if 1 in 10 of them went on, that's about ${count(n / 10)} a month, too few to tell one change from another soon.` });
    return pick({
      step: gap.id,
      is: "dark",
      says: `Nothing after ${low(last.label)} is measured.`,
      why: [`${low(last.label)}: ${per28(last)}. Nothing records what any of them did next.`, ...(last.role === "visit" ? (known.from ?? []) : []), `Not measured: ${dark.map((s) => s.label).join("; ")}.`, ...(share !== null && aim ? [`The aim (${aim.says}) needs ${percent(share)} of them to go all the way. Whether they do today nobody can say.`] : []), ...noted],
      wouldTell: `Record ${low(gap.label)}: ${gap.connect ?? "count it"}.`,
    });
  }
  // Only later steps are counted: say which, not that all of them are.
  const unread = main.filter((s) => !s.number);
  if (unread.length) {
    const next = must(unread[0]);
    return pick({ step: next.id, is: "dark", says: `Only ${and(measured.map((s) => low(s.label)))} ${measured.length > 1 ? "are" : "is"} measured.`, why: [`Not measured: ${unread.map((s) => s.label).join("; ")}.`, ...noted], wouldTell: `Count ${low(next.label)}: ${next.connect ?? "count it"}.` });
  }
  // Everything on the way is measured.
  const rated = main.filter((s) => s.rate);
  const small = rated.filter((s) => !must(s.rate).enough);
  if (small.length && small.length === rated.length) {
    const s = must(small[0]);
    return pick({ step: s.id, is: "unknown", says: `Too few have been through to say which step holds it back.`, why: [`${low(s.label)}: ${must(s.rate).top} of ${must(s.rate).of}.`], wouldTell: "More people at the top, or more weeks." });
  }
  const worse = rated
    .flatMap((s) => {
      const w = must(s.rate).weeks.filter((x) => x.of >= 30);
      const now = w.at(-1);
      const best = Math.max(0, ...w.slice(0, -1).map((x) => x.value));
      return now && best > 0 && now.value < best * 0.7 ? [{ s, now: now.value, best }] : [];
    })
    .sort((a, b) => a.now / a.best - b.now / b.best)[0];
  if (worse) return pick({ step: worse.s.id, is: "weak", says: `The share reaching ${low(worse.s.label)} is down against its own best week.`, why: [`${percent(worse.now)} last week, ${percent(worse.best)} at its best in the weeks before.`], wouldTell: null });
  const step = rated[0] ?? last;
  return pick({ step: step.id, is: "unknown", says: "Every step is measured, and none has fallen from its own best.", why: [...(back?.sensitive ? [back.sensitive.says] : [])], wouldTell: "An aim, or a change tried on one step, would say which matters." });
};

const personFirst = <T extends { person: boolean }>(xs: T[]): T[] => [...xs].sort((a, b) => Number(a.person) - Number(b.person));
const SHAPE_SET = new Set<string>(SHAPES);

export const earnsWith = (f: Pick<SystemFacts, "words" | "sets">): SystemData["earns"] => {
  const base = earnsOf(f.words);
  let earns: SystemData["earns"] = { ...base, by: "worked out", word: SHAPE_WORD[base.shape] };
  for (const s of personFirst(f.sets)) {
    if (s.earns && SHAPE_SET.has(s.earns)) earns = { ...earns, shape: s.earns, word: SHAPE_WORD[s.earns], because: `${s.by} said so`, by: s.by };
    if (s.price !== undefined) earns = { ...earns, price: { amount: s.price, per: s.per ?? "once", says: `${s.by} said so` }, by: s.by };
  }
  return earns;
};

// The measured share over an experiment's own days, never anyone's word for how it went.
const measuredOver = (f: SystemFacts, s: StepData, from: string, to: string): number | null => {
  const [source, metric] = (s.kind ?? "").split(":");
  if (source === "result") {
    const kinds = s.role === "pay" ? ["payment", "donation"] : s.role === "try" ? ["signup", "install"] : s.role === "visit" ? ["visit"] : [];
    const n = f.results.filter((r) => kinds.includes(r.kind) && r.day >= from && r.day <= to);
    return n.reduce((a, r) => a + (r.currency ? 1 : r.value), 0);
  }
  const series = f.series.find((x) => x.source === source && x.metric === metric);
  if (!series) return null;
  const days = series.days.filter(([d, v]) => d >= from && d <= to && v !== null);
  return days.length ? days.reduce((a, [, v]) => a + (v as number), 0) : null;
};
const experimentOf = (f: SystemFacts, x: SaidExperiment, steps: StepData[], chain: Chain[], price: Price | null): Experiment => {
  const at = steps.findIndex((s) => s.id === x.step);
  const b = steps[at];
  const a = at > 0 && steps[at - 1]?.route === b?.route ? steps[at - 1] : undefined;
  const to = x.until && x.until < f.today ? x.until : f.today;
  const top = b ? measuredOver(f, b, addDays(x.day, 1), to) : null;
  const of = a ? measuredOver(f, a, addDays(x.day, 1), to) : null;
  const came = top !== null && of !== null && of > 0 && top <= of ? { value: top / of, top, of } : null;
  const over = x.until !== null && x.until < f.today;
  const cameSays = came
    ? `${percent(came.value)} (${count(came.top)} of ${count(came.of)}) since ${shortDay(x.day)}${came.of < 30 ? ": too few to judge yet" : came.value >= x.low && came.value <= x.high ? ", inside what was expected" : came.value > x.high ? ", above what was expected" : ", below what was expected"}${over ? "" : ", still running"}.`
    : over
      ? "It ended and the step it acts on isn't measured, so there's no telling what it did."
      : "Nothing measures this step yet, so it can't come back until something does.";
  return { work: x.work ?? null, ended: x.ended ?? null, at: x.at, step: x.step, what: x.what, by: x.by, day: x.day, until: x.until, low: x.low, high: x.high, came, cameSays, worth: worthOf(chain, x.step, [x.low, x.high], price, f.assumptions) };
};

// The chain a route runs through, with the second route joining the last step of the first.
// After a break, today is what it's been since, not the average that still holds the days before.
export const chainOf = (steps: StepData[], route = "main"): Chain[] =>
  steps.filter((s) => s.route === route).map((s) => ({ step: s, number: s.number && s.broke ? { ...s.number, value: s.broke.now * WINDOW, days: WINDOW, source: `${s.number.source}, at the rate since ${shortDay(s.broke.day)}` } : s.number, rate: s.rate }));

const aimFor = (f: SystemFacts, steps: StepData[]): { aim: Aim | null; other: string | null } => {
  const main = steps.filter((s) => s.route === "main");
  const stepFor = (kind: Aim["kind"], says: string): string | null => {
    if (kind === "money" || kind === "customers") return main.find((s) => s.role === "pay")?.id ?? null;
    if (kind === "people") {
      if (/sign[- ]?up/i.test(says)) return (main.find((s) => s.role === "join") ?? main.find((s) => s.role === "try"))?.id ?? null;
      return (/users?\b/i.test(says) ? main.find((s) => s.role === "try") : main.find((s) => s.role === "visit"))?.id ?? null;
    }
    return null;
  };
  const said = personFirst(f.aims);
  // The latest that counts as a number, a person's over an agent's.
  let other: string | null = null;
  let aim: Aim | null = null;
  for (const a of said) {
    const p = parseAim(a.says, a.date, f.today);
    const step = stepFor(p.kind, a.says);
    if (p.kind === "other" || !step) other = a.says;
    else aim = { ...p, by: a.by, day: a.day, step };
  }
  return { aim, other: aim ? null : other };
};

export const systemOf = (f: SystemFacts): SystemData => {
  const earns = earnsWith(f);
  const defs = stepsFor(earns, f.cards, Boolean(f.reach && f.reach.found > 0));
  const { steps: shaped, metrics } = corrected(defs, personFirst(f.sets).map((s) => ({ steps: s.steps ?? [], by: s.by })));
  const end = through(f);
  const notes = f.cards.filter((c) => c.kind === "note" && /\b(count(ed|s)?|measur\w*|track\w*|drop-?off|analytics|can.t see)\b/i.test(c.note || c.label)).map((c) => c.note || c.label);
  const sources = { series: f.series, results: f.results, reach: f.reach, through: end, today: f.today, metrics, sites: f.sites, notes };
  const around = (from: string) => (f.moves ?? []).filter((m) => m.day >= from && m.day <= addDays(from, 6)).map((m) => m.says);
  const numbered = shaped.map((d) => ((n) => ({ ...d, ...n, weeks: n.weeks.map((w) => ((c) => (c.length ? { ...w, changes: c.slice(0, 4) } : w))(around(w.from))) }))(numberFor(d, sources)));
  // "Found with the problem" is only true of those who said it: mixed with others, they're on file.
  for (const s of numbered) if (s.route === "reach" && s.role === "found" && s.by === "worked out" && f.reach && (f.reach.said ?? f.reach.found) < f.reach.found) s.label = "On file";
  const steps: StepData[] = numbered.map((s, i) => {
    const before = i > 0 && must(numbered[i - 1]).route === s.route ? numbered[i - 1] : undefined;
    const rate = before ? rateOf(before, s) : null;
    const rateMissing = before && !rate && before.number && s.number ? (s.number.value > before.number.value ? "They're counted differently, so one isn't a share of the other." : before.number.value === 0 ? "Nobody has been through yet." : "Their days don't line up.") : null;
    // `before`'s rate is kept on the step it leads to, under its own id.
    const broke = brokeOf(f, s.kind);
    // The step after a break is read from the same day, since a small number can fall without being called one.
    const prior = before ? brokeOf(f, before.kind) : null;
    const down = broke ?? (prior && s.number ? ((n) => (n && n.now < n.before * STILL_DOWN ? { day: prior.day, ...n } : null))(since(f, s.kind, prior.day)) : null);
    return { ...s, rate: rate ? { ...rate, to: s.id } : null, rateMissing, broke: down, state: down ? "broke" : s.number ? "measured" : "dark", acting: f.acting[s.role] ?? [], could: couldOf(s, f.acting[s.role] ?? []) };
  });
  const { aim, other } = aimFor(f, steps);
  const main = chainOf(steps);
  const back = aim ? backwards({ chain: main, aim, price: earns.price, assumptions: f.assumptions }) : null;
  const constraint = constraintOf(steps, aim, back, { betSays: f.betSays, notes, changes: f.changes, from: f.from });
  const experiments = f.experiments.map((x) => experimentOf(f, x, steps, chainOf(steps, steps.find((s) => s.id === x.step)?.route ?? "main"), earns.price));
  for (const x of experiments) if (x.ended?.keep !== false) steps.find((s) => s.id === x.step)?.acting.push({ is: "experiment", at: x.at, name: x.what, says: x.cameSays });
  return {
    space: f.space,
    name: f.name,
    earns,
    window: f.series.length || f.results.length ? { from: addDays(end, -(WINDOW - 1)), to: end } : null,
    steps,
    aim,
    otherAim: other,
    back,
    constraint,
    experiments,
    assumptions: f.assumptions,
    notes,
  };
};

const COULD: Partial<Record<StepDef["role"], Could[]>> = {
  shown: [{ act: "work", says: "Have an agent find what people search for that no page answers" }],
  visit: [{ act: "work", says: "Have an agent rewrite the titles of the pages shown most and clicked least" }],
  try: [{ act: "code", says: "Have an agent change this page" }],
  ask: [{ act: "code", says: "Have an agent change this page" }],
  pay: [{ act: "predict", says: "Test a price" }],
  told: [{ act: "draft", says: "Draft what to say to them, for you to send" }],
  found: [{ act: "find", says: "Look for more people with the problem" }],
  stay: [{ act: "work", says: "Have an agent find why people leave" }],
};
const couldOf = (s: StepDef & Numbered, acting: Acting[]): Could[] => [
  ...(s.number ? [] : [{ act: "connect", says: `Measure it: ${s.connect ?? "count it"}` }]),
  ...(acting.some((a) => a.is === "waiting" || a.is === "copy") && s.role === "told" ? [{ act: "approve", says: "Read the drafts and send the ones you'd stand behind" }] : []),
  ...(COULD[s.role] ?? []),
  { act: "assume-step", says: "Say what you think it is, marked as your guess" },
];

// The lines a system reads as, for an agent and a terminal: the same numbers the screen draws.
export const systemWords = (s: SystemData): string[] => {
  const each = (p: Price) => `$${p.amount.toLocaleString("en-US")}${p.per === "once" ? "" : ` a ${p.per}`}`;
  const out: string[] = [`Earns: ${s.earns.word}${s.earns.price ? ` (${each(s.earns.price)}${s.earns.ways.length ? `; also ${s.earns.ways.map(each).join(", ")}` : ""})` : ""}. ${s.earns.because}.`, `Holding it back: ${s.constraint.says}`, ...s.constraint.why, ...(s.constraint.wouldTell ? [`What would tell: ${s.constraint.wouldTell}`] : []), ...s.constraint.also.map((a) => `Also: ${a.says}`)];
  const share = (x: StepData) => (!x.rate ? "" : x.route !== "main" ? `; ${count(x.rate.top)} of the ${count(x.rate.of)} before` : `; ${percent(x.rate.value)} of the step before${x.rate.enough ? "" : " (too small to judge)"}`);
  for (const x of s.steps) out.push(`${x.route === "main" ? "" : `[${x.route}] `}${x.label}: ${x.number ? `${per28(x)} (${x.number.source}${x.number.old > 3 ? `, ${x.number.old} days old` : ""})` : `not measured. ${x.missing ?? ""}`}${x.broke ? `; ${count(x.broke.now)} a day since ${shortDay(x.broke.day)}, ${count(x.broke.before)} before` : ""}${share(x)}.`);
  if (s.aim) out.push(`Aim: ${s.aim.says} (from ${s.aim.by}).`, ...(s.back?.says ?? []), ...(s.back?.sensitive ? [`Hangs most on: ${s.back.sensitive.says}`] : []));
  else if (s.otherAim) out.push(`Aim as said: ${s.otherAim}. No step's number counts it.`);
  for (const e of s.experiments) out.push(`Tried on “${s.steps.find((x) => x.id === e.step)?.label ?? e.step}”: ${e.what}. Expected ${percent(e.low)} to ${percent(e.high)}. ${e.cameSays} ${e.worth.says}`);
  return out;
};
