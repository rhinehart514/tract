// A model somebody can play with: a few numbers that can be moved, and what follows from them, worked
// out month by month. The app moves a slider and reads this; an agent asks for ten thousand versions of
// it and reads the same thing. Pure and small: a formula is read here, never handed to the language.

export interface Input {
  id: string;
  name: string;
  value: number;
  // How far it could really be off, and what the slider covers. Left out: half to double.
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  // Where the number came from. Without it, it's a guess and says so.
  from?: string;
}
export interface Output {
  id: string;
  name: string;
  // price * buyers - cost. `was.x` is x the month before, `month` counts from 1.
  is: string;
  unit?: string;
  // What `was.x` is in the first month.
  start?: number;
}
export interface Goal {
  out: string;
  at: number;
  // Left out: at least that much.
  under?: boolean;
}
export interface Case {
  id: string;
  name: string;
  set: Record<string, number>;
}
export interface Model {
  months: number;
  inputs: Input[];
  outputs: Output[];
  goal?: Goal;
  // Versions someone kept: the inputs that differ.
  cases?: Case[];
}
export const MOST_MONTHS = 60;
export const MOST_RUNS = 20_000;

export class ModelError extends Error {}

// ---- formulas

type Scope = Record<string, number>;
type Fn = (s: Scope) => number;
const FNS: Record<string, { n: [number, number]; f: (...x: number[]) => number }> = {
  min: { n: [1, 9], f: Math.min },
  max: { n: [1, 9], f: Math.max },
  round: { n: [1, 1], f: Math.round },
  floor: { n: [1, 1], f: Math.floor },
  ceil: { n: [1, 1], f: Math.ceil },
  abs: { n: [1, 1], f: Math.abs },
  sqrt: { n: [1, 1], f: Math.sqrt },
  if: { n: [3, 3], f: (c = 0, a = 0, b = 0) => (c ? a : b) },
};
const TOKEN = /\s*(?:(\d+(?:\.\d+)?)(%)?|([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?)|(<=|>=|==|!=|[-+*/^(),<>]))/y;
export interface Read {
  run: Fn;
  uses: Set<string>;
}
export const readFormula = (text: string): Read => {
  if (text.length > 500) throw new ModelError("That formula is too long. Split it into two.");
  const toks: { t: "n" | "id" | "op"; v: string }[] = [];
  TOKEN.lastIndex = 0;
  let at = 0;
  while (text.slice(at).trim()) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(text);
    if (!m) throw new ModelError(`“${text.slice(at).trim().slice(0, 12)}” doesn't belong in a formula.`);
    at = TOKEN.lastIndex;
    toks.push(m[1] !== undefined ? { t: "n", v: String(Number(m[1]) / (m[2] ? 100 : 1)) } : m[3] !== undefined ? { t: "id", v: m[3] } : { t: "op", v: m[4] ?? "" });
  }
  const uses = new Set<string>();
  let i = 0;
  const is = (v: string) => toks[i]?.t === "op" && toks[i]?.v === v;
  const need = (v: string) => {
    if (!is(v)) throw new ModelError(`A “${v}” is missing in “${text}”.`);
    i++;
  };
  let deep = 0;
  const atom = (): Fn => {
    const k = toks[i++];
    if (!k) throw new ModelError(`“${text}” stops too early.`);
    if (k.t === "n") return ((n) => () => n)(Number(k.v));
    if (k.t === "id") {
      if (!is("(")) {
        uses.add(k.v);
        return (s) => s[k.v] ?? 0;
      }
      i++;
      const f = Object.hasOwn(FNS, k.v) ? FNS[k.v] : undefined;
      if (!f) throw new ModelError(`There's no ${k.v}(). There's ${Object.keys(FNS).join(", ")}.`);
      const args: Fn[] = [];
      while (!is(")")) {
        args.push(any());
        if (!is(")")) need(",");
      }
      i++;
      if (args.length < f.n[0] || args.length > f.n[1]) throw new ModelError(`${k.v}() takes ${f.n[0] === f.n[1] ? f.n[0] : `${f.n[0]} or more`}.`);
      // Only the side it takes is read, so the other may rest on what nobody knows (src/env/recordrules.ts).
      if (k.v === "if") return ((c, a, b) => (s: Scope) => (c(s) ? a(s) : b(s)))(...(args as [Fn, Fn, Fn]));
      return (s) => f.f(...args.map((a) => a(s)));
    }
    if (k.v === "(") {
      if (++deep > 40) throw new ModelError("Too many brackets.");
      const x = any();
      need(")");
      return x;
    }
    if (k.v === "-") return ((x) => (s: Scope) => -x(s))(power());
    throw new ModelError(`“${k.v}” is in the wrong place in “${text}”.`);
  };
  const two = (next: () => Fn, ops: Record<string, (a: number, b: number) => number>) => (): Fn => {
    let a = next();
    for (let k = toks[i]; k?.t === "op" && Object.hasOwn(ops, k.v); k = toks[i]) {
      i++;
      const [l, r, f] = [a, next(), ops[k.v] as (a: number, b: number) => number];
      a = (s) => f(l(s), r(s));
    }
    return a;
  };
  function power(): Fn {
    const a = atom();
    if (!is("^")) return a;
    i++;
    const b = power();
    return (s) => a(s) ** b(s);
  }
  const times = two(power, { "*": (a, b) => a * b, "/": (a, b) => (b === 0 ? 0 : a / b) });
  const plus = two(times, { "+": (a, b) => a + b, "-": (a, b) => a - b });
  const any: () => Fn = two(plus, { "<": (a, b) => Number(a < b), ">": (a, b) => Number(a > b), "<=": (a, b) => Number(a <= b), ">=": (a, b) => Number(a >= b), "==": (a, b) => Number(a === b), "!=": (a, b) => Number(a !== b) });
  if (!toks.length) throw new ModelError("The formula is empty.");
  const run = any();
  if (i < toks.length) throw new ModelError(`“${toks[i]?.v ?? ""}” is in the wrong place in “${text}”.`);
  return { run, uses };
};

// ---- running it

export interface Ready {
  model: Model;
  // Worked out in the order they need each other, however they were written.
  steps: { id: string; run: Fn }[];
}
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
// Reads a model, or says in words what's wrong with it.
// `also`: names it may use that are read somewhere else (./offer.ts).
export const ready = (m: Model, also?: ReadonlySet<string>): Ready => {
  const ins = new Set(m.inputs.map((x) => x.id));
  const outs = new Map(m.outputs.map((x) => [x.id, x]));
  for (const id of [...ins, ...outs.keys()]) if (!NAME.test(id) || id === "month" || id === "was" || Object.hasOwn(FNS, id)) throw new ModelError(`“${id}” can't be a name. Use letters, numbers and _.`);
  if (ins.size !== m.inputs.length || outs.size !== m.outputs.length || m.outputs.some((o) => ins.has(o.id))) throw new ModelError("Two things in it have the same name.");
  const read = new Map(m.outputs.map((o) => [o.id, readFormula(o.is)]));
  const steps: Ready["steps"] = [];
  const state = new Map<string, "on" | "done">();
  const add = (id: string) => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "on") throw new ModelError(`${id} needs itself. Use was.${id} for the month before.`);
    state.set(id, "on");
    const r = read.get(id) as Read;
    for (const u of r.uses) {
      if (u === "month" || ins.has(u) || also?.has(u)) continue;
      if (u.startsWith("was.") ? ins.has(u.slice(4)) || outs.has(u.slice(4)) : outs.has(u)) {
        if (!u.startsWith("was.")) add(u);
        continue;
      }
      throw new ModelError(`${outs.get(id)?.name ?? id} uses “${u}”, which isn't here.`);
    }
    state.set(id, "done");
    steps.push({ id, run: r.run });
  };
  for (const id of outs.keys()) add(id);
  if (m.goal && !outs.has(m.goal.out)) throw new ModelError(`The goal is about “${m.goal.out}”, which isn't here.`);
  return { model: m, steps };
};
export const monthsOf = (m: Model): number => Math.max(1, Math.min(MOST_MONTHS, Math.round(m.months || 1)));
export type Ran = Record<string, number[]>;
export const run = (r: Ready, set: Record<string, number> = {}): Ran => {
  const out: Ran = {};
  const s: Scope = {};
  for (const x of r.model.inputs) s[x.id] = s[`was.${x.id}`] = set[x.id] ?? x.value;
  for (const o of r.model.outputs) {
    s[`was.${o.id}`] = o.start ?? 0;
    out[o.id] = [];
  }
  const n = monthsOf(r.model);
  for (let m = 1; m <= n; m++) {
    s.month = m;
    for (const st of r.steps) {
      const v = st.run(s);
      s[st.id] = Number.isFinite(v) ? v : 0;
    }
    for (const st of r.steps) {
      const v = s[st.id] ?? 0;
      s[`was.${st.id}`] = v;
      out[st.id]?.push(v);
    }
  }
  return out;
};
const lastOf = (r: Ran, id: string): number => r[id]?.at(-1) ?? 0;
export const meets = (g: Goal, v: number): boolean => (g.under ? v <= g.at : v >= g.at);

export const rangeOf = (x: Input): { min: number; max: number; step: number } => {
  const lo = x.min ?? (x.value > 0 ? x.value / 2 : x.value < 0 ? x.value * 2 : 0);
  const hi = x.max ?? (x.value > 0 ? x.value * 2 : x.value < 0 ? x.value / 2 : 1);
  const [min, max] = [Math.min(lo, x.value), Math.max(hi, x.value)];
  const span = max - min;
  return { min, max, step: x.step ?? (span <= 0 ? 1 : span >= 40 && Number.isInteger(x.value) ? 1 : 10 ** Math.floor(Math.log10(span / 40))) };
};

// The same runs every time, so a person and an agent asking the same thing read the same answer.
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};
// Most likely where it was put, and less so the further out.
const pick = (r: number, lo: number, mid: number, hi: number): number => {
  if (hi <= lo) return mid;
  const c = (mid - lo) / (hi - lo);
  return r < c ? lo + Math.sqrt(r * (hi - lo) * (mid - lo)) : hi - Math.sqrt((1 - r) * (hi - lo) * (hi - mid));
};
export interface Spread {
  runs: number;
  // At the end: one in ten is below `low`, half are below `mid`, one in ten is above `high`.
  outs: Record<string, { low: number; mid: number; high: number }>;
  // How many of 100 reach the goal; null without one.
  reach: number | null;
  // How many land where, for the output that matters.
  bars: { out: string; from: number; to: number; counts: number[] } | null;
}
export const mainOut = (m: Model): string | undefined => m.goal?.out ?? m.outputs.at(-1)?.id;
// Thousands of versions of it, each input landing somewhere it really could.
export const spread = (r: Ready, o: { runs?: number; set?: Record<string, number>; hold?: string[] } = {}): Spread => {
  const n = Math.max(1, Math.min(MOST_RUNS, Math.round(o.runs ?? 5000)));
  const next = dice(20_260);
  const hold = new Set(o.hold);
  const ins = r.model.inputs.map((x) => ({ id: x.id, mid: o.set?.[x.id] ?? x.value, ...rangeOf(x) }));
  const all: Record<string, number[]> = Object.fromEntries(r.model.outputs.map((x) => [x.id, []]));
  let hit = 0;
  const set: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    for (const x of ins) {
      const d = next();
      set[x.id] = hold.has(x.id) ? x.mid : pick(d, Math.min(x.min, x.mid), x.mid, Math.max(x.max, x.mid));
    }
    const ran = run(r, set);
    for (const id of Object.keys(all)) all[id]?.push(lastOf(ran, id));
    if (r.model.goal && meets(r.model.goal, lastOf(ran, r.model.goal.out))) hit++;
  }
  const outs: Spread["outs"] = {};
  for (const [id, xs] of Object.entries(all)) {
    xs.sort((a, b) => a - b);
    const at = (p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] ?? 0;
    outs[id] = { low: at(0.1), mid: at(0.5), high: at(0.9) };
  }
  const main = mainOut(r.model);
  const xs = main ? (all[main] ?? []) : [];
  let bars: Spread["bars"] = null;
  if (main && xs.length) {
    // The few wildest ones would flatten the rest.
    const [from, to] = [xs[Math.floor(xs.length * 0.01)] ?? 0, xs[Math.min(xs.length - 1, Math.floor(xs.length * 0.99))] ?? 0];
    const counts = Array.from({ length: 24 }, () => 0);
    if (to > from) for (const x of xs) if (x >= from && x <= to) { const i = Math.min(23, Math.floor(((x - from) / (to - from)) * 24)); counts[i] = (counts[i] ?? 0) + 1; }
    bars = { out: main, from, to, counts };
  }
  return { runs: n, outs, reach: r.model.goal ? Math.round((hit / n) * 100) : null, bars };
};
export interface Sway {
  id: string;
  name: string;
  // The main output with this one at its lowest and its highest, everything else left alone.
  low: number;
  high: number;
}
// Which numbers matter most: the first is the one to go and find out.
export const sways = (r: Ready, set: Record<string, number> = {}): Sway[] => {
  const main = mainOut(r.model);
  if (!main) return [];
  return r.model.inputs
    .map((x) => ((g) => ({ id: x.id, name: x.name, low: lastOf(run(r, { ...set, [x.id]: g.min }), main), high: lastOf(run(r, { ...set, [x.id]: g.max }), main) }))(rangeOf(x)))
    .sort((a, b) => Math.abs(b.high - b.low) - Math.abs(a.high - a.low));
};
// What one input would have to be for the goal to be met, everything else left alone. Looks well past
// its range, so the answer can be "more than anyone would pay". Null when no number of it does.
export const solve = (r: Ready, id: string, set: Record<string, number> = {}): number | null => {
  const g = r.model.goal;
  const x = r.model.inputs.find((y) => y.id === id);
  if (!g || !x) return null;
  const at = (v: number) => meets(g, lastOf(run(r, { ...set, [id]: v }), g.out));
  const here = set[id] ?? x.value;
  if (at(here)) return here;
  const { min, max } = rangeOf(x);
  const span = Math.max(max - min, Math.abs(here), 1);
  // The nearest one either way: out in growing steps, then closed in on.
  let best: number | null = null;
  for (const way of [1, -1]) {
    let last = here;
    for (let k = 1; k <= 400; k++) {
      const v = here + way * span * (k <= 200 ? k / 100 : 2 + ((k - 200) / 10) ** 2);
      if (min >= 0 && v < 0) break;
      if (at(v)) {
        let [no, yes] = [last, v];
        for (let j = 0; j < 40; j++) {
          const mid = (no + yes) / 2;
          if (at(mid)) yes = mid;
          else no = mid;
        }
        if (best === null || Math.abs(yes - here) < Math.abs(best - here)) best = yes;
        break;
      }
      last = v;
    }
  }
  return best;
};
// One input, or two against each other: the main output at each step across their ranges.
export const sweep = (r: Ready, a: string, b?: string, o: { set?: Record<string, number>; steps?: number } = {}): { a: number[]; b: number[]; at: number[][] } => {
  const n = Math.max(2, Math.min(40, o.steps ?? 12));
  const along = (id: string | undefined): number[] => {
    const x = r.model.inputs.find((y) => y.id === id);
    if (!x) return [0];
    const g = rangeOf(x);
    return Array.from({ length: n }, (_, i) => g.min + ((g.max - g.min) * i) / (n - 1));
  };
  const [as, bs] = [along(a), b ? along(b) : [0]];
  const main = mainOut(r.model) ?? "";
  return { a: as, b: bs, at: bs.map((y) => as.map((x) => lastOf(run(r, { ...o.set, [a]: x, ...(b ? { [b]: y } : {}) }), main))) };
};

// ---- in words

export const amount = (n: number, unit = ""): string => {
  const big = Math.abs(n) >= 100 ? Math.round(n) : Math.abs(n) >= 10 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100;
  const s = Math.abs(big).toLocaleString("en-US");
  const neg = big < 0 ? "-" : "";
  return unit === "$" ? `${neg}$${s}` : unit === "%" ? `${neg}${s}%` : `${neg}${s}${unit ? ` ${unit}` : ""}`;
};
const when = (m: Model): string => (monthsOf(m) > 1 ? ` in month ${monthsOf(m)}` : "");
// What an agent reads, and what a person would be told: where it lands, how sure that is, what matters.
export const modelWords = (r: Ready, o: { set?: Record<string, number>; runs?: number } = {}): string[] => {
  const m = r.model;
  const base = run(r, o.set);
  const unit = (id: string) => m.outputs.find((x) => x.id === id)?.unit ?? "";
  const s = spread(r, o);
  const main = mainOut(m);
  const top = sways(r, o.set).filter((x) => x.low !== x.high).slice(0, 3);
  const g = m.goal;
  const out = [`${m.outputs.map((x) => `${x.name}: ${amount(lastOf(base, x.id), x.unit)}`).join(", ")}${when(m)}.`];
  if (main) {
    const k = s.outs[main];
    const name = m.outputs.find((x) => x.id === main)?.name ?? main;
    if (k) out.push(`Across ${s.runs.toLocaleString("en-US")} versions, ${name} lands between ${amount(k.low, unit(main))} and ${amount(k.high, unit(main))} four times in five, and around ${amount(k.mid, unit(main))} in the middle.`);
    if (top.length) out.push(`What moves it most: ${top.map((x) => `${x.name} (${amount(x.low, unit(main))} to ${amount(x.high, unit(main))})`).join(", ")}.`);
  }
  if (g) {
    const name = m.outputs.find((x) => x.id === g.out)?.name ?? g.out;
    out.push(`${name} of ${g.under ? "at most" : "at least"} ${amount(g.at, unit(g.out))} happens in ${s.reach ?? 0} of 100 versions.`);
    if (!meets(g, lastOf(base, g.out)))
      for (const x of top) {
        const v = solve(r, x.id, o.set);
        const i = m.inputs.find((y) => y.id === x.id);
        if (v !== null && i) out.push(`It gets there if ${x.name} is ${amount(v, i.unit)}, not ${amount(o.set?.[x.id] ?? i.value, i.unit)}.`);
      }
  }
  const guesses = m.inputs.filter((x) => !x.from).map((x) => x.name);
  if (guesses.length) out.push(`Only guesses so far: ${guesses.join(", ")}.`);
  return out;
};
