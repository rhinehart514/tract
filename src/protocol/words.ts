// Any answer in words, without knowing what kind of thing it is: what a terminal prints, an agent
// reads, a screen reader hears and a voice says. If a kind needs its own case here, the thing isn't
// saying enough about itself; fix it there.

import type { Can, Day, Group, Seen, Series, State, Thing, Value } from "./types.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayWords = (d: Day, now: Date = new Date()): string => {
  const [y = 0, m = 1, n = 1] = d.split("-").map(Number);
  return `${MONTHS[m - 1] ?? ""} ${n}${y === now.getFullYear() ? "" : `, ${y}`}`;
};
export const numberWords = (n: number): string => (Math.abs(n) >= 10 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
// The word for a tone, for where there's no colour or shape: nothing for the quiet ones.
export const TONE_WORDS: Record<State["tone"], string> = { good: "Good", bad: "Bad", wait: "Waiting", quiet: "" };
export const HOW_WORDS = { median: "the middle day of", mean: "the average of", sum: "all of", latest: "the last of" } as const;

export const valueWords = (v: Value): string => {
  const n = v.value === null ? "not known" : typeof v.value === "string" ? v.value : v.unit === "$" ? `$${v.value.toFixed(2)}` : `${numberWords(v.value)}${v.unit ? ` ${v.unit}` : ""}`;
  return `${v.label}: ${n}${v.over ? `, ${HOW_WORDS[v.over.how]} ${dayWords(v.over.from)}${v.over.from === v.over.to ? "" : ` to ${dayWords(v.over.to)}`}` : ""}`;
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
// A line in a sentence: where it started, where it is, what broke it, and what isn't known.
export const seriesWords = (s: Series): string => {
  const read = s.days.filter((d): d is [string, number] => d[1] !== null);
  const [first, last] = [read[0], read.at(-1)];
  if (!first || !last) return `${s.label}: nothing read yet.`;
  const missed = s.days.length - read.length;
  const [a, b] = [mean(read.slice(0, 7).map((d) => d[1])), mean(read.slice(-7).map((d) => d[1]))];
  const peak = read.reduce((x, d) => (d[1] > x[1] ? d : x), first);
  return [
    `${s.label}, ${dayWords(first[0])} to ${dayWords(last[0])}: about ${numberWords(a)} a day in the first week, ${numberWords(b)} in the last. Most on ${dayWords(peak[0])}, ${numberWords(peak[1])}.`,
    ...s.breaks.map((x) => x.says),
    ...(missed ? [`${missed} ${missed === 1 ? "day wasn't" : "days weren't"} read.`] : []),
    ...(s.judged ? [] : [`Filed by ${s.from.name}; never used to say whether a change worked.`]),
  ].join(" ");
};
export const canWords = (c: Can): string => `${c.label} (${c.act})${c.needs === "yes" ? ", once a person says yes" : ""}: ${c.then}${c.undo ? ` To undo: ${c.undo}` : " It can't be undone."}`;

export type Length = "line" | "short" | "full";
export interface Telling {
  length?: Length;
  // For whoever will act on it: where each thing is, and its version.
  addresses?: boolean;
  now?: Date;
}
export const thingWords = (t: Thing, o: Telling = {}): string[] => {
  const length = o.length ?? "short";
  const now = o.now ?? new Date();
  const state = t.state && !t.says.toLowerCase().includes(t.state.label.toLowerCase()) && !t.name.toLowerCase().includes(t.state.label.toLowerCase()) ? `${t.state.label}. ` : "";
  const day = t.day && !t.name.includes(dayWords(t.day, now)) ? `${dayWords(t.day, now)}. ` : "";
  const head = `${t.name}${/[.?!]$/.test(t.name) ? "" : "."} ${day}${state}${t.says === t.name ? "" : t.says}`.trim();
  const out = [o.addresses ? `${head} [${t.at || "everything"}]` : head];
  if (length === "line") return out;
  out.push(...(t.more ?? []));
  if (t.waits && !(t.more ?? []).some((m) => t.waits?.plan.shows.includes(m))) out.push(t.waits.plan.shows);
  if (length === "short") return out;
  out.push(...(t.values ?? []).map(valueWords), ...(t.series ?? []).map(seriesWords));
  if (t.by) out.push(`By ${t.by.name}.`);
  if (t.open) out.push(`${t.open.label}: ${t.open.url}`);
  if (o.addresses) out.push(...(t.links ?? []).map((l) => `${l.as}: ${l.name} [${l.to}]`), ...(t.can ?? []).map((c) => `Can be asked for: ${canWords(c)}`), `version ${t.version}`);
  return out;
};
const groupWords = (g: Group, o: Telling): string[] => [
  `${g.label}${g.total > g.things.length ? ` (${g.things.length} of ${g.total})` : ` (${g.total})`}`,
  ...g.things.flatMap((t) => thingWords(t, { ...o, length: o.length === "full" ? (g.things.length === 1 ? "full" : "short") : "line" }).map((l, i) => `${i ? "    " : "  "}${l.replace(/\n/g, "\n    ")}`)),
  ...(g.more ? [o.addresses ? `  More: look again with kind "${g.kind}" and after "${g.more}"` : "  There's more."] : []),
];
export const tell = (s: Seen, o: Telling = {}): string => (s.thing ? [thingWords(s.thing, { ...o, length: o.length ?? "full" }).join("\n"), ...s.groups.map((g) => groupWords(g, o).join("\n"))].join("\n\n") : "Nothing has changed.");
