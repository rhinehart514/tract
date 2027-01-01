// Any answer in words, without knowing what kind of thing it is: what a terminal prints, an agent
// reads, a screen reader hears and a voice says (aloud.ts makes these words ones to say out loud). If
// a kind needs its own case here, the thing isn't saying enough about itself; fix it there.
// Three rules: the most important first, nothing said twice, and nothing only a colour or a mark says.

import type { Can, Day, Group, Plan, Seen, Series, Thing, Value } from "./types.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayWords = (d: Day, now: Date = new Date()): string => {
  const [y = 0, m = 0, n = 0] = d.slice(0, 10).split("-").map(Number);
  const month = MONTHS[m - 1];
  return month && n ? `${month} ${n}${y === now.getFullYear() ? "" : `, ${y}`}` : d;
};
const span = (from: Day, to: Day, now: Date) => (from === to ? dayWords(from, now) : `${dayWords(from, now)} to ${dayWords(to, now)}`);
const DAY = 86_400_000;
const at = (d: Day) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const daysBetween = (a: Day, b: Day) => Math.round((at(b) - at(a)) / DAY);
const dayOf = (now: Date): Day => new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export const numberWords = (n: number): string => (n !== 0 && Math.abs(n) < 0.05 ? "under 0.1" : Math.abs(n) >= 10 ? Math.round(n).toLocaleString("en-US") : String(Math.round(n * 10) / 10));
export const HOW_WORDS = { median: "the middle day of", mean: "the average of", sum: "all of", latest: "the last of" } as const;

const count = (n: number, unit = ""): string => {
  if (/^\p{Sc}$/u.test(unit)) return `${n < 0 ? "-" : ""}${unit}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  return `${numberWords(n)}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}`;
};
export const valueText = (v: Value, now: Date = new Date()): string => `${v.value === null ? `not known${v.guess ? `, ${oneLine(v.guess.by.name)} thinks ${typeof v.guess.value === "string" ? oneLine(v.guess.value) : count(v.guess.value, v.unit)}` : ""}` : typeof v.value === "string" ? v.value : count(v.value, v.unit)}${v.over ? `, ${HOW_WORDS[v.over.how]} ${span(v.over.from, v.over.to, now)}` : ""}`;
export const valueWords = (v: Value, now: Date = new Date()): string => `${v.label}: ${valueText(v, now)}`;

// Words other people wrote can carry marks that move a terminal's cursor or turn text round: shown as
// what they are, so what's read is what's there.
export const plainText = (s: string): string => s.replace(/\r\n?|[\u2028\u2029]/g, "\n").replace(/[^\P{Cc}\n\t]|[\p{Bidi_Control}\u200B\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu, "\uFFFD");
// Whether something in it would be read as other than what it is.
export const hides = (s: string): boolean => plainText(s) !== s.replace(/\r\n?|[\u2028\u2029]/g, "\n");
export const oneLine = (s: string) => plainText(s).replace(/\s+/g, " ").trim();
// Compared by its words alone, so a comma or a capital doesn't make a repeat look new.
const bare = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}%$]+/gu, " ").trim()} `;
const long = (s: string) => bare(s).trim().split(" ").length > 2;
const has = (told: string, s: string) => bare(told).includes(bare(s));
// The start of something cut short with "…".
const stem = (s: string) => (s.endsWith("…") ? s.slice(0, -1).trimEnd() : null);
const beginsCut = (all: string, s: string) => ((x) => x !== null && oneLine(all).startsWith(x))(stem(s));
const sentence = (s: string) => (/[.?!…:;][”"’')\]]*$/.test(s) ? s : `${s}.`);

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const readOf = (s: Series) => s.days.filter((d): d is [Day, number] => d[1] !== null);
// Numbers come about three days late, so a line that stops before that isn't being read any more.
const LATE = 5;
const staleWords = (ss: Series[], now: Date): string => {
  const last = ss.map((s) => readOf(s).at(-1)?.[0] ?? s.through).filter(Boolean).sort().at(-1);
  const ago = last ? daysBetween(last, dayOf(now)) : 0;
  return last && ago > LATE ? `Out of date: nothing read since ${dayWords(last, now)}, ${ago} days ago.` : "";
};
const missedWords = (s: Series, now: Date): string => {
  const [first, last] = [readOf(s)[0]?.[0] ?? "", readOf(s).at(-1)?.[0] ?? ""];
  const missed = s.days.filter((d) => d[1] === null && d[0] > first && d[0] < last).map((d) => d[0]);
  if (!missed.length) return "";
  const runs: [Day, Day][] = [];
  for (const d of missed) {
    const run = runs.at(-1);
    if (run && daysBetween(run[1], d) === 1) run[1] = d;
    else runs.push([d, d]);
  }
  const says = `${missed.length} ${missed.length === 1 ? "day wasn't" : "days weren't"} read, so nobody knows what ${missed.length === 1 ? "it was" : "they were"}`;
  return `${says}${runs.length <= 3 ? `: ${runs.map((r) => span(...r, now)).join(", ")}` : ""}.`;
};
// A line in a sentence: where it started, where it is, what broke it, and what isn't known. `told` is
// what has been said already, which isn't said again.
export const seriesWords = (s: Series, now: Date = new Date(), told = ""): string => {
  const read = readOf(s);
  const [first, last] = [read[0], read.at(-1)];
  if (!first || !last) return `${s.label}: nothing read yet.`;
  const week = (from: Day, days: number) => numberWords(mean(read.filter((d) => Math.abs(daysBetween(from, d[0])) < 7 && daysBetween(from, d[0]) * days >= 0).map((d) => d[1])));
  const [a, b] = [week(first[0], 1), week(last[0], -1)];
  const peak = read.reduce((x, d) => (d[1] > x[1] ? d : x), first);
  // Two weeks that overlap can't be set against each other.
  const lately = daysBetween(first[0], last[0]) < 13;
  const rate = read.length === 1 ? `${numberWords(last[1])}.` : lately ? `about ${numberWords(mean(read.map((d) => d[1])))} a day.` : a === b ? `about ${a} a day in the first week and in the last.` : `about ${a} a day in the first week, ${b} in the last.`;
  return [
    `${s.label}, ${span(first[0], last[0], now)}: ${rate}${read.length > 2 && peak[1] > first[1] ? ` Most on ${dayWords(peak[0], now)}, ${numberWords(peak[1])}.` : ""}`,
    ...s.breaks.map((x) => oneLine(x.says)).filter((x) => !has(told, x)),
    missedWords(s, now),
    staleWords([s], now),
    s.judged ? "" : `Filed by ${oneLine(s.from.name)}; never used to say whether a change worked.`,
  ].filter(Boolean).join(" ");
};
export const undoWords = (undo: string | null): string => (undo ? `To undo it: ${undo}` : "It can't be undone.");
export const canWords = (c: Can): string => `${c.label} (${c.act})${c.needs === "yes" ? ", once a person says yes" : ""}: ${c.then} ${undoWords(c.undo)}`;
// All of what a yes covers, and never less: nothing here is dropped for having been said already.
export const planWords = (p: Plan): string => `${plainText(p.shows)}\n\n${undoWords(p.undo)}`;

export type Length = "line" | "short" | "full";
export interface Telling {
  length?: Length;
  // The length for what was looked at, when it's what's in it that was asked for.
  head?: Length;
  // For whoever will act on it: where each thing is, and its version.
  addresses?: boolean;
  now?: Date;
}
interface Around {
  // Where it is, when that isn't clear from where it's told.
  in?: string;
  // What has been said just before it.
  told?: string;
}

// The state is left out only when the sentence opens with it, or gives it with its number ("fell 64%").
// Anywhere else the word could be somebody else's, in what they named or wrote.
const stateIn = (label: string, name: string, says: string): boolean => {
  const [word, all] = [bare(label), bare(`${name}. ${says}`)];
  return bare(says).startsWith(word) || bare(name) === word || (all.includes(word) && /^(\d|from )/.test(all.slice(all.indexOf(word) + word.length)));
};
const headWords = (t: Thing, now: Date, o: Around & { name: boolean; says: boolean }): string => {
  const name = o.name ? oneLine(t.name) : "";
  const full = oneLine(t.says);
  const repeat = full.split(" ").length > 4 && o.told !== undefined && has(o.told, full);
  const says = !o.says || repeat || bare(full) === bare(t.name) ? "" : full;
  const day = t.day ? dayWords(t.day, now) : "";
  const beside = [day && !has(`${name} ${says}`, day) ? day : "", o.in ? `in ${oneLine(o.in)}` : ""].filter(Boolean).join(", ");
  const ends = name === "" || /[.?!…][”"’')\]]*$/.test(name);
  const state = t.state && !stateIn(t.state.label, name, says) ? sentence(t.state.label) : "";
  return [
    ends || !beside ? name && sentence(name) : `${name}, ${beside}.`,
    ends && beside ? `${beside.charAt(0).toUpperCase()}${beside.slice(1)}.` : "",
    state,
    says && sentence(says),
    has(says, "out of date") ? "" : staleWords(t.series ?? [], now),
  ].filter(Boolean).join(" ");
};
// A number that's the last week of a line told in full: the line says it.
const inLine = (v: Value, ss: Series[]) => v.over?.how === "mean" && ss.some((s) => [bare(s.metric), bare(s.label)].includes(bare(v.label)) && readOf(s).at(-1)?.[0] === v.over?.to && readOf(s).length > 13);

export const thingWords = (t: Thing, o: Telling & Around = {}): string[] => {
  const length = o.length ?? "short";
  const now = o.now ?? new Date();
  // What it rests on goes with the address: whoever acts on it must not take a guess for what happened.
  const address = o.addresses ? ` [${t.at || "everything"}]${t.standing && t.standing !== "observed" ? ` (${t.standing})` : ""}` : "";
  if (length === "line") return [headWords(t, now, { ...o, name: true, says: true }) + address];
  const more = (t.more ?? []).map(plainText);
  const plan = t.waits ? planWords(t.waits.plan) : "";
  const rest = plan ? [plan] : more;
  // What's told whole just below isn't told in short above it.
  const name = !(plan && (has(plan, t.name) || beginsCut(plan, t.name))) && !rest.some((m) => beginsCut(m, t.name));
  const says = !(plan && has(plan, t.says)) && !rest.some((m) => beginsCut(m, t.says) || bare(m) === bare(t.says));
  const head = headWords(t, now, { ...o, name, says }) + address;
  const out = [head];
  const all = () => [o.told ?? "", ...out].join("\n");
  if (plan) out.push(plan);
  for (const m of more) {
    const [first = "", ...after] = m.split("\n");
    const left = after.length && bare(first) === bare(t.name) ? after.join("\n").trim() : m;
    if (left && !(long(left) && has(all(), left)) && !(plan && has(plan, left))) out.push(left);
  }
  if (length === "short") return out;
  const series = t.series ?? [];
  for (const v of t.values ?? []) if (!inLine(v, series)) out.push(plainText(valueWords(v, now)));
  for (const s of series) out.push(plainText(seriesWords(s, now, all())));
  if (t.by && !has(all(), `by ${t.by.name}`)) out.push(`By ${oneLine(t.by.name)}.`);
  if (t.open) out.push(`${t.open.label}: ${oneLine(t.open.url)}`);
  if (o.addresses && t.data) out.push(`As data: ${JSON.stringify(t.data)}`);
  if (o.addresses) out.push(...(t.links ?? []).map((l) => `${l.as}: ${oneLine(l.name)} [${l.to}]`), ...(t.can ?? []).map((c) => `Can be asked for: ${canWords(c)}`), `version ${t.version}`);
  else if (t.can?.length) out.push(`Can be asked for here: ${t.can.map((c) => c.label).join("; ")}.`);
  return out;
};

const spaceOf = (address: string) => address.split("/")[0] ?? "";
// What to call the product a thing is in, for a list with several products' things in it.
export const placeOf = (s: Seen, t: Thing): string => {
  if (s.thing?.at !== "" || !t.at.includes("/")) return "";
  const space = spaceOf(t.at);
  if (space === "~") return "every product";
  return s.groups.flatMap((g) => g.things).find((x) => x.at === space)?.name ?? space;
};
const groupWords = (s: Seen, g: Group, told: string, before: Set<string>, o: Telling): string[] => {
  // One thing can be in two groups: it's told in the first.
  const fresh = g.things.filter((t) => !before.has(t.at));
  const above = g.things.length - fresh.length;
  for (const t of fresh) before.add(t.at);
  if (!g.total) return [`${g.label}: nothing.`];
  const length: Length = o.length !== "full" ? "line" : g.things.length === 1 ? "full" : "short";
  return [
    `${g.label} (${g.total > g.things.length && g.things.length ? `${g.things.length} of ${g.total}` : g.total}${above ? `, ${above} told above` : ""})${g.says ? `: ${g.says}` : ""}`,
    ...(g.by ? [`  ${g.by.slice(0, 12).map((b) => `${b.label}: ${b.total}`).join(", ")}${g.by.length > 12 ? `, and ${g.by.length - 12} more` : ""}`] : []),
    ...fresh.flatMap((t) => thingWords(t, { ...o, length, told, in: placeOf(s, t) }).map((l, i) => `${i ? "    " : "  "}${l.replace(/\n/g, "\n    ")}`)),
    ...(g.more ? [o.addresses ? `  More: look again with kind "${g.kind}" and after "${g.more}"` : "  There's more."] : []),
  ];
};
export const tell = (s: Seen, o: Telling = {}): string => {
  if (!s.thing) return "Nothing has changed.";
  // Only past the product itself: "Everything" isn't somewhere to be in.
  const place = s.path.length > 1 ? (s.path.at(-1)?.name ?? "") : "";
  const head = thingWords(s.thing, { ...o, length: o.head ?? o.length ?? "full", in: place }).join("\n");
  const before = new Set<string>([s.thing.at]);
  return [head, ...s.groups.map((g) => groupWords(s, g, head, before, o).join("\n"))].join("\n\n");
};
