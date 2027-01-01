// Every kind a founder works with, as a pane: one table (docs/adr/0055). A row says what people call
// it, which conditions it takes and on which fields, and how it follows what's picked in another pane.
// A new kind joins by adding a row: the sentence reader, the workspace and the following all read this.
// Pure.

import type { Query, Surface } from "./workspace.ts";

export type Where = NonNullable<Query["where"]>[number];
export type Form = NonNullable<Surface["as"]>;

export interface PaneKind {
  // The kind looked at (src/env/kinds.ts).
  kind: string;
  label: string;
  // What people call it. `tags`: a word that also says a condition, like "revenue".
  words: { re: RegExp; tags?: string[] }[];
  // The conditions it takes, by their meaning, and the fields each one is.
  takes: Record<string, Where>;
  // The field "over $500" is about, and the one "this month" is about.
  money?: string;
  day?: string;
  // How it narrows to something picked elsewhere. "record": only what the record ties to it.
  // "business": everything of the same business, since nothing ties it more closely.
  follows: "record" | "business";
  // What ties it, in words, for whoever asks why a row is or isn't there.
  by: string;
  // Higher leads: others follow it.
  rank: number;
}

const is = (field: string, v: string): Where => ({ field, is: v });
const yn = (field: string): Record<string, Where> => ({ [field]: is(field, "yes"), [`!${field}`]: is(field, "no") });
const state = (...ids: string[]): Record<string, Where> => Object.fromEntries(ids.map((id) => [`state:${id}`, is("state", id)]));

export const PANE_KINDS: PaneKind[] = [
  {
    kind: "goal", label: "Objectives", rank: 9, day: "due", money: "money", follows: "record",
    by: "ideas name their objective; an aim set on a business holds everything in it",
    words: [{ re: /\b(objectives?|goals?|targets?|aims?|priorit(y|ies)|okrs?|milestones?)\b/g }],
    takes: { late: is("late", "yes"), ...state("open", "paused", "done", "waiting", "taken") },
  },
  {
    kind: "approach", label: "Approaches", rank: 8, money: "money", follows: "record",
    by: "the objective an idea is for, and the version it's being tried as",
    words: [{ re: /\b(approach(es)?|strateg(y|ies)|tactics?|forks?|bets?|experiments?|ideas?|versions?|go[- ]to[- ]markets?|gtms?)\b/g }],
    takes: { ...yn("paid"), ...yn("heard"), replied: is("heard", "yes"), "!replied": is("heard", "no"), ...state("going", "paused", "standing", "stopped", "taken"), "state:running": is("state", "going") },
  },
  {
    kind: "person", label: "People", rank: 4, day: "day", follows: "record",
    by: "the version they were found on, the copy that went to them, and the money and replies tied to them",
    words: [
      { re: /\b(people|persons?|contacts?|leads?|prospects?|users?|subscribers?|audience|folks|relationships?|everyone|everybody|anyone|buyers?|clients?)\b/g },
      { re: /\bcustomers?\b/g, tags: ["paid"] },
      { re: /\b(repl(y|ies)|respondents?|responders?)\b/g, tags: ["replied"] },
      { re: /\bwho(?= (has |have |'s )?(replied|responded|answered|written|wrote|got|paid|bought|signed))/g },
    ],
    takes: { ...yn("replied"), ...yn("paid"), "state:waiting-on-you": is("state", "waiting-on-you") },
  },
  {
    kind: "evidence", label: "Evidence", rank: 3, day: "day", follows: "record",
    by: "the idea it's for or against",
    words: [{ re: /\b(evidence|proof|quotes?|sources?|(research|findings)(?=,? (and|&|with) (the )?(evidence|proof|quotes?|sources?)))\b/g }],
    takes: {},
  },
  {
    kind: "share", label: "Who gets what", rank: 3, day: "until", follows: "record",
    by: "the objective it was given to",
    words: [{ re: /\b(who gets what|allocat(ions?|ed|ing)|resources?|what (each|every) (one|bet|idea|approach|experiment) (gets|has|may use|can use)|how (it|everything|the (money|budget|work|effort)) is (split|shared|divided)( out| up)?|(shared|split|divided) (out|up|between)|where the (effort|budget) goes)\b/g }],
    takes: {},
  },
  {
    kind: "research", label: "What's been looked into", rank: 2, day: "day", follows: "record",
    by: "what it was looked into for",
    words: [{ re: /\b(researched|(research|findings)(?!,? (and|&|with) (the )?(evidence|proof|quotes?|sources?))|(been |being |already )?(looked|looking) (into|up)|investigat(ed|ions?|ing)|(open|unanswered) questions|what (we|agents) (already )?(know|found out)|(still )?(unknowns?|uncertain)|found out)\b/g }],
    takes: { ...state("open", "held", "known", "changed", "old", "nothing") },
  },
  {
    kind: "money", label: "Money", rank: 5, money: "amount", day: "day", follows: "record",
    by: "the copy a payment came through and who paid; the work or objective money was spent on or set for",
    words: [
      { re: /\b(money|cash|dollars|financ\w+|economics|p&l)\b/g },
      { re: /\b(revenue|income|sales|payments?|earnings|mrr)\b/g, tags: ["way:in"] },
      { re: /\b(spend(ing)?|spent|costs?|expenses?|bills?|outgoings?)\b/g, tags: ["way:out"] },
      { re: /\b(budgets?|limits?|caps?)\b/g, tags: ["way:limit"] },
    ],
    takes: { "way:in": is("way", "in"), "way:out": is("way", "out"), "way:limit": is("way", "limit") },
  },
  {
    kind: "offer", label: "Offers", rank: 2, money: "price", follows: "record",
    by: "the version that makes it",
    words: [{ re: /\b(offers?|offering|pric(e|es|ing)|packages?)\b/g }],
    takes: {},
  },
  {
    kind: "fact", label: "Claims", rank: 1, day: "day", follows: "business",
    by: "the business that says it",
    words: [{ re: /\b(claims?|facts?|promises?)\b/g }],
    takes: { "state:unproven": { field: "state", not: "verified" }, ...state("verified") },
  },
  {
    kind: "part", label: "What was measured", rank: 1, follows: "business",
    by: "the business it was measured on",
    words: [{ re: /\b(numbers|metrics?|measure(d|ments?)|stats|statistics|analytics|kpis?|conversion( rates?)?|broken steps?|steps?(?= (that )?(broke|fell)))\b/g }],
    takes: { ...state("broke", "measured", "dark") },
  },
  {
    kind: "page", label: "Parts of the site", rank: 1, follows: "business",
    by: "the business whose site it is",
    words: [{ re: /\b(pages?|site|website|traffic|visitors?|visits)\b/g }],
    takes: {},
  },
  {
    kind: "business", label: "How it runs", rank: 6, follows: "business",
    by: "the business it draws",
    words: [{ re: /\b(channels?( drawing)?|drawing|diagram|funnel|how (it|the business|[a-z]+) works?)\b/g }],
    takes: {},
  },
  {
    kind: "change", label: "What was done", rank: 1, day: "day", follows: "business",
    by: "the business it was done to",
    words: [{ re: /\b(changes?|changed|shipped|releases?|results|what came of (it|them))\b/g }],
    takes: {},
  },
  {
    kind: "work", label: "Work", rank: 3, money: "cost", day: "day", follows: "record",
    by: "the objective or idea it was started for",
    words: [{ re: /\b(work|tasks?|jobs|runs?|in progress|being worked on|agents? (at work|working))\b/g }],
    takes: { ...state("running", "open", "paused", "done", "failed") },
  },
  {
    kind: "copy", label: "Drafts", rank: 3, follows: "record",
    by: "the version it's written for and who it goes to",
    words: [{ re: /\b(drafts?|copy|emails?|posts?|messages?|writing|content)\b/g }],
    takes: { "state:draft": is("state", "draft"), ...state("approved", "out") },
  },
  {
    kind: "flow", label: "Flows", rank: 1, follows: "business",
    by: "the business it runs in",
    words: [{ re: /\b(flows?|automations?|loops?|sequences?|what happens by itself)\b/g }],
    takes: {},
  },
  {
    kind: "authority", label: "Authority", rank: 2, follows: "record",
    by: "the objective handed over; otherwise the businesses it holds in",
    words: [{ re: /\b(authorit(y|ies)|permissions?|standing yes(es)?|without asking|allowed to do|agents? (are |may )?(allowed|can do))\b/g }],
    takes: {},
  },
  {
    kind: "receipt", label: "Done outside", rank: 2, money: "cost", day: "day", follows: "record",
    by: "what was asked for, and who it reached",
    words: [{ re: /\b(receipts?|done outside|went out|sent out|outbox|actions?)\b/g }],
    takes: { ...state("done", "failed") },
  },
  {
    kind: "waiting", label: "Waiting on you", rank: 4, day: "day", follows: "record",
    by: "the copy or work that waits",
    words: [{ re: /\b(waiting (on|for) (me|you|my (yes|approval))|needs? (me|my (yes|approval))|approvals?|to approve|decisions?|inbox)\b/g }],
    takes: {},
  },
  {
    kind: "next", label: "Next moves", rank: 2, follows: "record",
    by: "what each move is about",
    words: [{ re: /\b(next (moves?|steps?|things?|up)|suggestions?|what (to do|comes) next)\b/g }],
    takes: {},
  },
  {
    kind: "play", label: "Plays", rank: 2, day: "day", follows: "record",
    by: "the approach it was saved from",
    words: [{ re: /\b(plays?|playbooks?)\b/g }],
    takes: {},
  },
  {
    kind: "lesson", label: "What's learned", rank: 1, day: "day", follows: "business",
    by: "the business it was said for",
    words: [{ re: /\b(lessons?|learned|learnt|learnings?|takeaways?|what worked)\b/g }],
    takes: {},
  },
  {
    kind: "check", label: "Checks", rank: 1, follows: "business",
    by: "the business it's wrong in",
    words: [{ re: /\b(checks?|problems?|issues?|errors?)\b/g }],
    takes: {},
  },
];
// A kind of record a business was taught (docs/adr/0056), called what its pack calls it. The pack's word
// wins over ours where they're the same words.
export const ownPane = (k: { id: string; one: string; many: string }): PaneKind => {
  const word = (s: string) => s.toLowerCase().trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[- ]+");
  return { kind: k.id, label: k.many, rank: 4, day: "day", follows: "record", by: "what it names, and what names it", takes: {}, words: [{ re: new RegExp(`(?<![a-z0-9])(${word(k.many)}|${word(k.one)})(?![a-z0-9])`, "g") }] };
};
// What a pane of it is called inside its workspace.
export const paneId = (kind: string): string => kind.replace(/[^a-z0-9]+/g, "-");
// What two kinds were called before there was one model of a business (docs/adr/0061): a pane or a link
// saved under the old name opens the same thing.
const WAS: Record<string, string> = { system: "business", "system-step": "part" };
export const kindNow = (kind: string): string => (Object.hasOwn(WAS, kind) ? (WAS[kind] ?? kind) : kind);
export const paneKind = (kind: string): PaneKind | undefined => PANE_KINDS.find((k) => k.kind === kindNow(kind));

// ---- relative days, kept as words so a saved pane stays right

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => Date.UTC(y, m, d);
// "@today", "@week", "@lastweek", "@month", "@lastmonth", "@nextmonth", "@quarter", "@nextquarter", "@year",
// "@nextyear", "@q1" and "@q1end", each with a shift in days.
export const dayOf = (word: string, today: string): string | null => {
  const m = /^@(today|week|lastweek|nextweek|month|lastmonth|nextmonth|quarter|nextquarter|year|nextyear|q[1-4](?:end)?)([+-]\d{1,4})?$/.exec(word);
  if (!m) return null;
  const [y, mo, d] = today.split("-").map(Number) as [number, number, number];
  const now = utc(y, mo - 1, d);
  const monday = now - ((new Date(now).getUTCDay() + 6) % 7) * DAY;
  const at = (): number => {
    const name = m[1] as string;
    if (name === "today") return now;
    if (name === "week") return monday;
    if (name === "lastweek") return monday - 7 * DAY;
    if (name === "nextweek") return monday + 7 * DAY;
    if (name === "month") return utc(y, mo - 1, 1);
    if (name === "lastmonth") return utc(y, mo - 2, 1);
    if (name === "nextmonth") return utc(y, mo, 1);
    if (name === "quarter") return utc(y, Math.floor((mo - 1) / 3) * 3, 1);
    if (name === "nextquarter") return utc(y, Math.floor((mo - 1) / 3) * 3 + 3, 1);
    if (name === "year") return utc(y, 0, 1);
    if (name === "nextyear") return utc(y + 1, 0, 1);
    const q = Number(name[1]) - 1;
    // The one that's on or still to come.
    const year = utc(y, q * 3 + 3, 0) < now ? y + 1 : y;
    return name.endsWith("end") ? utc(year, q * 3 + 3, 0) : utc(year, q * 3, 1);
  };
  return ymd(at() + Number(m[2] ?? 0) * DAY);
};
// Between two days, both counted.
export const within = (field: string, when: string): Where[] => {
  const from = (w: string): Where => ({ field, over: `${w}-1` });
  if (/^last\d+$/.test(when)) return [from(`@today-${when.slice(4)}`)];
  if (when === "today") return [{ field, is: "@today" }];
  if (when === "week") return [from("@week"), { field, under: "@week+7" }];
  if (when === "lastweek") return [from("@lastweek"), { field, under: "@week" }];
  if (when === "nextweek") return [from("@nextweek"), { field, under: "@week+14" }];
  if (when === "month") return [from("@month"), { field, under: "@nextmonth" }];
  if (when === "lastmonth") return [from("@lastmonth"), { field, under: "@month" }];
  if (/^q[1-4]$/.test(when)) return [from(`@${when}`), { field, under: `@${when}end+1` }];
  if (when === "quarter") return [from("@quarter"), { field, under: "@nextquarter" }];
  if (when === "year") return [from("@year"), { field, under: "@nextyear" }];
  return [from(`@${when}`)];
};

// ---- the room each gets, side by side

export const widths = (n: number): number[] => (n <= 1 ? [12] : n === 2 ? [7, 5] : n === 3 ? [4, 4, 4] : n === 4 ? [6, 6, 6, 6] : n === 5 ? [4, 4, 4, 6, 6] : Array.from({ length: n }, () => 4));
