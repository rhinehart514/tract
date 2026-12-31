// How values and days read in a pane.

import { localDay, shortDay } from "../../../src/core/dates.ts";

export const num = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 });
// Cents are written in full: "$0.20", never "$0.2".
const dollars = (n: number): string => (Number.isInteger(n) || Math.abs(n) >= 100 ? num(n) : n.toFixed(2));
export const amount = (n: number, unit = "$"): string => (unit === "$" ? `$${dollars(n)}` : `${num(n)} ${unit}`);
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const value = (v: { value: string | number | null; unit?: string } | undefined): string => (v === undefined || v.value === null ? "" : isDay(v.value) ? shortDay(v.value) : typeof v.value === "number" ? (v.unit ? amount(v.value, v.unit) : num(v.value)) : v.value);
export const daysFrom = (day: string, today = localDay()): number => Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
// "31 days left", "4 days late": what a due day means today.
export const dueWords = (day: string): { says: string; late: boolean } => {
  const n = daysFrom(day);
  return { says: n < 0 ? `${-n} ${n === -1 ? "day" : "days"} late` : n === 0 ? "due today" : n <= 60 ? `${n} ${n === 1 ? "day" : "days"} left` : `by ${shortDay(day)}`, late: n < 0 };
};
