// A sentence that orders something done rather than asking to see it: money moved between objectives, a
// standing yes, this screen used on another business, a new approach to try, or the last change undone.
// Read before anything else looks at the words (docs/adr/0055), so an order is never mistaken for a
// page to put together. It only reads: what happens is shown first, and a person says yes. Pure.

import { meantBy, type Named } from "./naming.ts";

export type Ordered =
  | { is: "undo" }
  // `from` and `to`: the words each objective was called by. `each`: dollars out of each source.
  | { is: "move"; from: string[]; to: string; each: number; wrong?: string }
  | { is: "authority"; words: string }
  | { is: "reuse"; on: string }
  | { is: "try"; words: string; price: string; who: string };

const MONEY = /\$\s?(\d[\d,]*(?:\.\d+)?)(k)?|\b(\d[\d,]*) (?:dollars|bucks)\b/g;
const amount = (m: RegExpExecArray): number => Number((m[1] ?? m[3] ?? "0").replace(/,/g, "")) * (m[2] ? 1000 : 1);
// What an objective is called, without the words around it.
const called = (s: string): string => s.replace(/^(the |my |our )?(objective |goal |target )?/i, "").replace(/\s+(objective|goal|target)$/i, "").replace(/['’]s (money|budget)$/i, "").replace(/[.,;!]+$/, "").trim();
const listed = (s: string): string[] => {
  // "#470, #416 and #362" is three; a name with "and" in it stays whole unless there are commas.
  const parts = /,|#\d+\s+(and|&)\s+#\d+/i.test(s) ? s.split(/\s*,\s*(?:and\s+)?|\s+(?:and|&)\s+/i) : /\s+and\s+from\s+/i.test(s) ? s.split(/\s+and\s+from\s+/i) : [s];
  return parts.map(called).filter(Boolean);
};

const move = (text: string): Ordered | null => {
  const t = text.replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  if (!/^(please |can you |could you |let'?s )?(move|shift|put|take|give|reallocate|redirect|transfer|pull)\b/i.test(t)) return null;
  const sums = [...t.matchAll(MONEY)] as RegExpExecArray[];
  if (!sums.length) return null;
  // The amounts come out, so the names around them can be read.
  const bare = t.replace(MONEY, "§").replace(/§(\s+(more|extra|each|apiece|of (the )?money|worth))*/gi, "§");
  const END = String.raw`(?=\s*(?:,?\s*(?:and\s+)?(?:take|pull|put|give|move|shift)\b|[,;]?\s+(?:from|out of|into|behind|toward|towards|onto|to)\b|§|$))`;
  const from = new RegExp(String.raw`\b(?:from|out of)\s+(.+?)(?=\s*(?:,?\s*(?:and\s+)?(?:put|give|move|shift|add)\b|\s(?:into|behind|toward|towards|onto|to)\b|$))`, "i").exec(bare)?.[1];
  const dest = new RegExp(String.raw`\b(?:behind|into|toward|towards|onto|(?<!\bit )to|(?<=\bit )to)\s+(?!it\b)(.+?)${END}`, "i").exec(bare)?.[1] ?? /\bgive\s+(?!it\b)(.+?)\s+§/i.exec(bare)?.[1];
  // "$300 of A's money to B": A is the source.
  const of = /§\s+of\s+(.+?)['’]s(?: money| budget)?\s+(?:to|into|behind)\b/i.exec(t.replace(MONEY, "§"))?.[1];
  const sources = of ? [called(of)] : from ? listed(from) : [];
  const to = dest ? called(dest) : "";
  if (!to && !sources.length) return null;
  if (!from && !of && !/\b(behind|into|toward|towards|onto|to)\b/i.test(bare)) return null;
  const eachAt = sums.find((m) => /^\s*(more\s+)?(each|apiece)\b/i.test(t.slice(m.index + m[0].length)) || /\beach\b.{0,6}$/i.test(t.slice(0, m.index)));
  const whole = sums.find((m) => m !== eachAt);
  const n = Math.max(1, sources.length);
  const each = eachAt ? amount(eachAt) : whole ? Math.round((amount(whole) / n) * 100) / 100 : 0;
  const wrong = !to
    ? "Say which objective the money goes to."
    : !sources.length
      ? "Say which objective the money comes out of."
      : eachAt && whole && amount(whole) !== amount(eachAt) * n
        ? `$${amount(eachAt).toLocaleString("en-US")} from each of ${n} is $${(amount(eachAt) * n).toLocaleString("en-US")}, not $${amount(whole).toLocaleString("en-US")}.`
        : "";
  return { is: "move", from: sources, to, each, ...(wrong ? { wrong } : {}) };
};

const AGENTS = String.raw`(?:an? |the |my |any |our )?(?:agents?|claude|codex|cursor)`;
const OUTWARD = String.raw`(?:send|post|e-?mail|reply|message|write to|follow|text|publish|spend|buy|contact|answer|dm)`;
const authority = (t: string): boolean => {
  if (/\?\s*$/.test(t) || /^(what|which|show|see|list|let me|who|how|do|does|can i|is|are)\b/i.test(t)) return false;
  return (
    new RegExp(String.raw`^(?:please )?(?:let|allow|authori[sz]e|permit)\s+${AGENTS}\b`, "i").test(t) ||
    new RegExp(String.raw`^(?:please )?give\s+${AGENTS}\s+(?:authority|permission|the go[- ]ahead|a standing yes)\b`, "i").test(t) ||
    new RegExp(String.raw`\b${AGENTS}\s+(?:may|can|is allowed to|are allowed to)\s+${OUTWARD}`, "i").test(t) ||
    new RegExp(String.raw`^(?:never|don'?t)\s+let\s+${AGENTS}\b`, "i").test(t) ||
    new RegExp(String.raw`^(?:please )?(?:you (?:can|may) )?${OUTWARD}\b.*\bwithout (?:asking|checking with|my (?:ok|yes|approval))`, "i").test(t)
  );
};

const reuse = (t: string, businesses: readonly Named[]): string | null => {
  if (!/\b(this|that|the same|same)\b/i.test(t) || /\?\s*$/.test(t)) return null;
  if (!/^(please |can you |could you |let'?s )?(use|open|copy|reuse|re-use|put|set|do|run|bring|make|give me|same|i (want|need|'?d like))\b/i.test(t)) return null;
  const meant = meantBy(t, businesses);
  if (meant.named.length !== 1) return null;
  // "this"/"the same" must be the thing carried, to or for the one named.
  return /\b(this|that|same)\b( (place|screen|view|workspace|setup|set-up|board|dashboard|table|one|thing|layout))?( up)?( (too|again|as well))? (on|for|in|at|to|over to)\b/i.test(t) || /^(please )?(use|open|reuse|do) (this|that)\b.*\b(on|for|in|at)\b/i.test(t) ? (meant.named[0] as string) : null;
};

const PRICE = /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:a|per|\/|each)\s?(?:month|mo|year|week|seat|job|visit)\b|\s+once\b)?/i;
// The amount and how often, out of a sentence that has one: what a price is kept as.
export const priceIn = (s: string): string => PRICE.exec(s)?.[0] ?? "";
const attempt = (t: string): Ordered | null => {
  const m = /^(?:please |let'?s |let us |can we |we should |i want to |i'?d like to |what if (?:we|i) )?(?:try|trying|test|experiment with|pilot)\s+(.+?)[?.!]*$/i.exec(t) ?? /^(?:(?:a )?(?:new|another|second) (?:approach|way|experiment)|fork(?: this| it)?)\s*:\s*(.+?)[.!]*$/i.exec(t);
  const words = m?.[1]?.trim() ?? "";
  if (words.length < 6 || /^(again|it|this|that|them|now)\b/i.test(words)) return null;
  const who = /\b(?:sell(?:ing)?(?: it)? to|aim(?:ing)?(?: it)? at|pitch(?:ing)?(?: it)? to|target(?:ing)?)\s+(.+?)(?=\s+(?:at|for)\s+\$|[,.]|$)/i.exec(words)?.[1] ?? "";
  return { is: "try", words, price: PRICE.exec(words)?.[0] ?? "", who: who.trim() };
};

export const readOrder = (text: string, businesses: readonly Named[] = []): Ordered | null => {
  const t = text.replace(/\s+/g, " ").trim().replace(/[’]/g, "'");
  if (!t || t.length > 600) return null;
  if (/^(please |can you )?(?:(?:oops|whoops|wait|no|sorry|actually)[,!.]* )*(undo( (that|it|this|the last( (one|change|thing))?|my last( change)?))?|put (it|that|them) back( (how|as) (it|they) (was|were))?|revert (that|it)|take (that|it) back)( please)?[.!]*$/i.test(t)) return { is: "undo" };
  if (authority(t)) return { is: "authority", words: t };
  const on = reuse(t, businesses);
  if (on) return { is: "reuse", on };
  return move(t) ?? attempt(t);
};

// Which of these the words call by name: by its number, its whole name, or words only it has.
export const named = <T extends { name: string }>(phrase: string, among: readonly T[]): { one: T } | { many: T[] } => {
  const low = (s: string) => s.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  const want = low(phrase);
  const number = /#(\d+)/.exec(want)?.[1];
  const words = want.split(/[^a-z0-9]+/).filter((w) => w && !["the", "a", "an", "my", "our", "one"].includes(w));
  const by: ((x: T) => boolean)[] = [
    (x) => low(x.name) === want,
    ...(number ? [(x: T) => new RegExp(`#${number}(?!\\d)`).test(x.name)] : []),
    (x) => low(x.name).includes(want),
    (x) => words.length > 0 && words.every((w) => low(x.name).split(/[^a-z0-9]+/).includes(w)),
  ];
  for (const fits of number ? by.slice(0, 2) : by) {
    const hit = among.filter(fits);
    if (hit.length === 1) return { one: hit[0] as T };
    if (hit.length > 1) return { many: hit };
  }
  return { many: [] };
};
