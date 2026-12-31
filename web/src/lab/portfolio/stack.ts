// Every business on the same steps (docs/specs/business-lab.md, "Portfolio"): which columns there are,
// what order the businesses go in, one scale for all of them, the sentence over them and how the day's
// agent money moves between them. Pure.

import { shortDay } from "../../../../src/core/dates.ts";
import type { Role } from "../../../../src/core/system.ts";
import type { SystemData } from "../../../../src/core/systemread.ts";
import { viewOf, type Station } from "../system/model.ts";

export const COLUMNS: { id: string; word: string; roles: Role[] }[] = [
  { id: "shown", word: "Shown", roles: ["shown"] },
  { id: "visit", word: "Came", roles: ["visit"] },
  { id: "try", word: "Tried or joined", roles: ["try", "join", "list"] },
  { id: "ask", word: "Asked", roles: ["ask"] },
  { id: "pay", word: "Paid", roles: ["pay"] },
  { id: "stay", word: "Stayed", roles: ["stay"] },
];

export interface Cellish {
  column: number;
  station: Station;
}
export interface Stacked {
  space: string;
  name: string;
  data: SystemData;
  cells: Cellish[];
  // The column it's held back at, or -1.
  held: number;
  broke: boolean;
  // Nothing about it is measured.
  unread: boolean;
}

const columnOf = (role: Role) => COLUMNS.findIndex((c) => c.roles.includes(role));

export const stackedOf = (data: SystemData): Stacked => {
  const view = viewOf(data);
  const cells: Cellish[] = [];
  for (const st of view.stations) {
    const column = columnOf(st.step.role);
    // Two steps in one column: the first counted one stands for it.
    if (column < 0) continue;
    const had = cells.findIndex((c) => c.column === column);
    if (had < 0) cells.push({ column, station: st });
    else if (cells[had]?.station.size === null && st.size !== null) cells[had] = { column, station: st };
  }
  const at = data.steps.find((s) => s.id === data.constraint.step);
  return { space: data.space, name: data.name, data, cells: cells.sort((a, b) => a.column - b.column), held: at ? columnOf(at.role) : -1, broke: data.constraint.is === "broke", unread: cells.every((c) => c.station.size === null) };
};

const biggest = (b: Stacked) => Math.max(0, ...b.cells.map((c) => c.station.size ?? 0));
// What broke first, then by how many find it: the ones where something is at stake.
export const ordered = (all: Stacked[]): Stacked[] => [...all].sort((a, b) => Number(b.broke) - Number(a.broke) || biggest(b) - biggest(a) || a.name.localeCompare(b.name));

// One scale for every business, so a bar in one can be held against a bar in another.
export const domainOf = (all: Stacked[]): number => Math.max(1000, ...all.flatMap((b) => b.cells.flatMap((c) => [c.station.size ?? 0, c.station.was ?? 0])));

// Only the columns some business has.
// A column goes by what its businesses call that step when they all call it the same, so the head of
// the column and the sentences under it use one name.
export const columnWord = (all: Stacked[], column: number): string => {
  const labels = all.flatMap((b) => b.cells.filter((c) => c.column === column).map((c) => c.station.step.label));
  // One business's own words don't head a column the others are read against.
  return new Set(labels).size === 1 && (labels.length > 1 || all.length === 1) ? (labels[0] as string) : (COLUMNS[column]?.word ?? "");
};

export const columnsOf = (all: Stacked[]): number[] => COLUMNS.map((_, i) => i).filter((i) => all.some((b) => b.cells.some((c) => c.column === i)));

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const names = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const few = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const num = (n: number) => few[n] ?? n.toLocaleString("en-US");

// What the stack shows, in the two things worth saying first: what broke, and where the counting stops.
export const headline = (all: Stacked[]): string => {
  const out: string[] = [];
  const broke = all.filter((b) => b.broke);
  if (broke.length) {
    const day = (b: Stacked) => b.data.steps.find((s) => s.broke)?.broke?.day;
    out.push(broke.length > 2 ? `${num(broke.length)} businesses have fallen lately.` : `${names(broke.map((b) => b.name))} fell${broke.length === 1 && broke[0] && day(broke[0]) ? ` on ${shortDay(day(broke[0]) as string)}` : ""}.`);
  }
  const unpaid = all.filter((b) => !b.data.steps.some((s) => s.role === "pay" && s.number));
  if (all.length > 1 && unpaid.length === all.length) out.push("No business counts a payment yet.");
  else if (all.length === 1) out.push(all[0]?.data.constraint.says ?? "");
  else {
    const stops = all.filter((b) => !b.broke && b.data.constraint.is === "dark").length;
    if (stops) out.push(`${stops === all.length && stops > 1 ? `All ${stops}` : `${num(stops)} of ${all.length}`} ${plural(stops, "stops", "stop")} being counted partway.`);
  }
  return out.filter(Boolean).slice(0, 2).join(" ") || "Every business, step by step.";
};

const nickel = (n: number) => Math.round(Math.floor(n * 20 + 1e-6)) / 20;
// Giving one business more of the day: when the others' shares leave no room, they give it up in
// proportion, so what's on screen never adds up to more than the day.
export const rebalance = (shares: Record<string, number>, space: string, usd: number, daily: number): Record<string, number> => {
  const mine = Math.min(daily, Math.max(0, nickel(usd)));
  const others = Object.entries(shares).filter(([s, v]) => s !== space && v > 0);
  const taken = others.reduce((n, [, v]) => n + v, 0);
  const room = daily - mine;
  const keep = taken > room + 1e-9 ? (v: number) => nickel((v * room) / taken) : (v: number) => v;
  return { ...Object.fromEntries(others.map(([s, v]) => [s, keep(v)])), [space]: mine };
};
// What would have to be said to get from one split to another: what's given up first, so there's room.
export const movesBetween = (from: Record<string, number>, to: Record<string, number>): { space: string; usd: number; was: number }[] =>
  [...new Set([...Object.keys(from), ...Object.keys(to)])]
    .map((space) => ({ space, usd: to[space] ?? 0, was: from[space] ?? 0 }))
    .filter((m) => Math.abs(m.usd - m.was) > 1e-9)
    .sort((a, b) => a.usd - a.was - (b.usd - b.was));
