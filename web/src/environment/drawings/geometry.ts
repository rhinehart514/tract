// The sums and places behind the instruments. Pure, so tests hold them without a browser.

import type { Input, Model, Output } from "../../../../src/core/model.ts";

// A count as a height, on a log scale: 1 is just visible, the most fills it.
export const logHeight = (v: number, most: number, tall: number, floor = 6): number => {
  if (!(v > 0) || !(most > 0)) return 0;
  const k = Math.log10(1 + v) / Math.log10(1 + Math.max(most, v));
  return Math.max(floor, Math.round(k * tall));
};

// A model that is a channel: a count, shares taken of it one after another, then perhaps a price.
export interface Stage {
  rate: Input;
  out: Output;
}
export interface Channel {
  top: Input;
  stages: Stage[];
  price: Input | null;
  money: Output | null;
}
export const channelOf = (m: Model): Channel | null => {
  const inputs = new Map(m.inputs.map((x) => [x.id, x]));
  const top = inputs.get("top");
  if (!top || m.months > 1) return null;
  const stages: Stage[] = [];
  let prev = "top";
  let money: Output | null = null;
  let price: Input | null = null;
  for (const o of m.outputs) {
    const parts = o.is.split("*").map((s) => s.trim());
    if (parts.length === 1 && parts[0] === "top") continue;
    const [a, b] = parts;
    if (parts.length !== 2 || a !== prev || !b) return null;
    const by = inputs.get(b);
    if (!by) return null;
    if (b === "price") [price, money] = [by, o];
    else stages.push({ rate: by, out: o });
    prev = o.id;
  }
  return { top, stages, price, money };
};

export interface Flowing {
  // How many reach each column: the top, then each stage.
  counts: number[];
  money: number | null;
  // What each column would have to hold for the goal, keeping the shares after it.
  needs: (number | null)[];
  goal: number | null;
}
export const flowing = (c: Channel, goal: number | null, set: Record<string, number>): Flowing => {
  const v = (x: Input) => set[x.id] ?? x.value;
  const counts = [v(c.top)];
  for (const s of c.stages) counts.push((counts.at(-1) ?? 0) * v(s.rate));
  const last = counts.at(-1) ?? 0;
  const money = c.price ? last * v(c.price) : null;
  const end = goal === null ? null : c.price ? (v(c.price) > 0 ? goal / v(c.price) : null) : goal;
  const needs: (number | null)[] = counts.map(() => null);
  let need = end;
  for (let i = counts.length - 1; i >= 0; i--) {
    needs[i] = need;
    const rate = i > 0 ? v((c.stages[i - 1] as Stage).rate) : 0;
    need = need !== null && rate > 0 ? need / rate : null;
  }
  return { counts, money, needs, goal };
};

// A drag up or down, as a share on a log scale: 160 pixels is ten times.
export const dragShare = (from: number, dy: number, low = 0.001, high = 1): number => {
  const v = Math.max(low, Math.min(high, Math.max(low, from) * 10 ** (-dy / 160)));
  return Number(v.toPrecision(3));
};

export const firstNumber = (s: string): number | null => {
  const m = /-?\d[\d,]*(?:\.\d+)?/.exec(s);
  return m ? Number(m[0].replace(/,/g, "")) : null;
};

// Where a day sits between two others, 0 to 1.
const day = (d: string) => Date.parse(`${d}T12:00:00Z`) / 864e5;
export const along = (d: string, from: string, to: string): number => (day(to) === day(from) ? 0.5 : (day(d) - day(from)) / (day(to) - day(from)));
export const dayAt = (from: string, to: string, k: number): string => new Date((day(from) + Math.round(Math.max(0, Math.min(1, k)) * (day(to) - day(from)))) * 864e5).toISOString().slice(0, 10);

// The columns a surface takes of twelve, snapped to the widths that lay out.
export const SPANS = [4, 6, 8, 12] as const;
export const snapSpan = (columns: number): number => SPANS.reduce<number>((best, s) => (Math.abs(s - columns) < Math.abs(best - columns) ? s : best), 12);

// Which surfaces go side by side: a full-width one is a row of its own; a run of narrower ones becomes
// two columns, each next one into the shorter.
export interface Block<T> {
  full: T | null;
  columns: [T[], T[]] | null;
  split: number;
}
export const blocksOf = <T>(items: T[], span: (x: T) => number, tall: (x: T) => number): Block<T>[] => {
  const out: Block<T>[] = [];
  let run: T[] = [];
  const close = () => {
    if (!run.length) return;
    if (run.length === 1) out.push({ full: run[0] as T, columns: null, split: 12 });
    else {
      const split = Math.max(4, Math.min(8, span(run[0] as T)));
      const columns: [T[], T[]] = [[], []];
      const high = [0, 0];
      for (const x of run) {
        const k = (high[0] as number) <= (high[1] as number) ? 0 : 1;
        columns[k].push(x);
        high[k] = (high[k] as number) + tall(x);
      }
      out.push({ full: null, columns, split });
    }
    run = [];
  };
  for (const x of items) {
    if (span(x) >= 12) {
      close();
      out.push({ full: x, columns: null, split: 12 });
    } else run.push(x);
  }
  close();
  return out;
};
