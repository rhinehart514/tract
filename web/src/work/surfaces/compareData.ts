// The table a comparison is: options across, what matters down. What the things already say about
// themselves fills it; what a person or an agent wrote on the surface goes over that. Pure.

import type { Cell, Option, Row, Surface } from "../../../../src/core/workspace.ts";
import type { Thing } from "../../../../src/protocol/types.ts";
import { valueText } from "../../../../src/protocol/words.ts";

export interface Col extends Option {
  thing?: Thing | undefined;
}
export interface Said extends Cell {
  // Written on the surface, not read from the thing.
  own: boolean;
}
export interface Table {
  cols: Col[];
  rows: Row[];
  cell: (col: Col, row: string) => Said | null;
}

const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
export const idFrom = (name: string, taken: readonly string[]): string => {
  const base = ID.test(name) ? name : name.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(-50).replace(/^-+/, "") || "row";
  for (let i = 1; ; i++) {
    const id = i === 1 ? base : `${base}-${i}`;
    if (!taken.includes(id)) return id;
  }
};

export const tableOf = (surface: Pick<Surface, "options" | "rows" | "cells">, things: Thing[]): Table => {
  const live = things.filter((t) => t.state?.id !== "away");
  const byAt = new Map(live.map((t) => [t.at, t]));
  const cols: Col[] = [];
  const used = new Set<string>();
  // The surface's own order first: that's where a person dragged them to.
  for (const o of surface.options ?? []) {
    const thing = o.at ? byAt.get(o.at) : undefined;
    if (thing) used.add(thing.at);
    cols.push({ ...o, thing });
  }
  for (const t of live) if (!used.has(t.at)) cols.push({ id: t.at, name: t.name, at: t.at, thing: t });

  const derived = new Map<string, Row & { n: number; from: string }>();
  for (const c of cols)
    for (const v of c.thing?.values ?? []) {
      // The workings behind a number aren't what options are chosen on.
      if (v.value === null || v.value === "" || v.id.startsWith("sum-") || v.id === "because") continue;
      const id = idFrom(v.id, []);
      const was = derived.get(id);
      if (was) was.n++;
      else derived.set(id, { id, name: v.label, n: 1, from: v.id, ...(v.unit ? { unit: v.unit } : {}) });
    }
  const own = surface.rows ?? [];
  const rows: Row[] = own.map((r) => ({ ...derivedRow(derived.get(r.id)), ...r }));
  // What one thing says about itself is no comparison beside options that say nothing.
  for (const [id, r] of derived) if (!own.some((x) => x.id === id) && (cols.length < 2 || r.n >= 2) && rows.length < 60) rows.push(derivedRow(r) as Row);

  const cell = (col: Col, row: string): Said | null => {
    const written = surface.cells?.[`${col.id}.${row}`] ?? (col.at ? surface.cells?.[`${col.at}.${row}`] : undefined);
    if (written) return { ...written, own: true };
    const v = col.thing?.values?.find((x) => idFrom(x.id, []) === row);
    return v && v.value !== null && v.value !== "" ? { value: v.value, own: false } : null;
  };
  return { cols, rows, cell };
};
const derivedRow = (r: (Row & { n: number; from: string }) | undefined): Row | undefined => (r ? { id: r.id, name: r.name, ...(r.unit ? { unit: r.unit } : {}) } : undefined);

export const numberIn = (v: string | number): number | null => {
  if (typeof v === "number") return v;
  const m = /^\s*(-)?\s*[$€£]?\s*(\d[\d,]*(\.\d+)?|\.\d+)\s*(k|m)?\s*%?\s*$/i.exec(v);
  if (!m) return null;
  const n = Number((m[2] ?? "").replace(/,/g, "")) * (m[4] ? (m[4].toLowerCase() === "k" ? 1e3 : 1e6) : 1);
  return m[1] ? -n : n;
};
export const shown = (c: Cell, unit: string | undefined): string => (typeof c.value === "number" ? valueText({ id: "", label: "", value: c.value, ...(unit ? { unit } : {}) }) : c.value);
// What was typed, kept as a number when that's all it is.
export const typed = (s: string): string | number => (/^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(s.trim()) ? Number(s.trim().replace(/,/g, "")) : s.trim().slice(0, 300));

// The best in a row, only when the row says which way is better and they differ.
export const bestIn = (t: Table, row: Row): Set<string> => {
  if (!row.good) return new Set();
  const said = t.cols.flatMap((c) => {
    const x = t.cell(c, row.id);
    const n = x ? numberIn(x.value) : null;
    return n === null ? [] : [{ id: c.id, n }];
  });
  if (said.length < 2 || said.every((s) => s.n === said[0]?.n)) return new Set();
  const top = (row.good === "up" ? Math.max : Math.min)(...said.map((s) => s.n));
  return new Set(said.filter((s) => s.n === top).map((s) => s.id));
};
export const allSame = (t: Table, row: Row): boolean => {
  const said = t.cols.map((c) => ((x) => (x ? String(x.value).trim().toLowerCase() : null))(t.cell(c, row.id)));
  return said.length > 1 && said.every((s) => s !== null && s === said[0]);
};
export const moved = <T>(list: T[], from: number, to: number): T[] => {
  const out = [...list];
  const [x] = out.splice(from, 1);
  if (x !== undefined) out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
};
