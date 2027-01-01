// What's been looked into, and what hasn't: one answer between every agent, whatever the question is
// about (the market, the code, buyers, a rival, a sum). Replayed from what was said, in the order it was
// settled, so two agents reaching for the same question read the same thing (docs/adr/0058). Pure.

import { atMs } from "./outcomes.ts";

// Small words that don't change what's being asked.
const SMALL = new Set("a an and are at be been by did do does for from had has have how i in is it its of on or our that the their them there they this to was we were what when where which who why will with you your".split(" "));
// "Stand-ups", "standups" and "standup" are one word; "pricing" stays apart from "price": a guess at
// stems would join things that aren't the same.
export const word = (w: string): string => (w.length > 3 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is") ? w.slice(0, -1) : w);
export const wordsOf = (ask: string): string[] => {
  const all = ask.normalize("NFKC").toLowerCase().replace(/[-'’‘]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
  const kept = all.filter((w) => !SMALL.has(w));
  return [...new Set((kept.length ? kept : all).map(word))].sort();
};
// The same words in any order are the same question.
export const markOf = (ask: string): string => wordsOf(ask).join(" ");
// Most of the words of the two together: worth telling, never taken as the same.
export const near = (a: string, b: string): boolean => {
  const [x, y] = [new Set(a.split(" ")), b.split(" ")];
  const both = y.filter((w) => x.has(w)).length;
  return both > 1 && both / (x.size + y.length - both) >= 0.6;
};

export const HOLD_MINUTES = 20;
export const GOOD_DAYS = 30;
const MINUTE = 60_000;
const DAY = 86_400_000;

// A claim on some questions, or answers to some, as they were said.
export interface Asked {
  seq: number;
  by: string;
  at: string;
  ask: string[];
  // What would be done differently once it's known, and what it's for.
  decides: string;
  for: string | null;
  minutes: number;
}
export interface Answer {
  ask: string;
  says: string;
  // How many it brought, where that means something. 0 is an answer too: looked, and nothing there.
  came: number | null;
  // What's still not known.
  left: string;
  // What it was read from: pages, files in the repo, addresses here.
  from: string[];
  good: number;
}
export interface Told {
  seq: number;
  by: string;
  at: string;
  day: string;
  rows: Answer[];
}
export type Said = ({ is: "asked" } & Asked) | ({ is: "told" } & Told);

export interface Question {
  // The number of what first asked it, and its place in that: its address.
  id: string;
  mark: string;
  ask: string;
  decides: string;
  for: string | null;
  // Who has it now, until when. Gone once it's answered.
  held: { by: string; since: string; until: number } | null;
  answer: (Answer & { by: string; at: string; day: string; seq: number }) | null;
  // What was known before that, when it said something else.
  before: { says: string; by: string; day: string } | null;
  // How many times somebody reached for it after it was known or taken: work that wasn't done twice.
  saved: number;
}
export type Standing = "open" | "held" | "known" | "nothing" | "old" | "changed";
// When what an answer was read from last changed, by the answer's number.
export type Changed = ReadonlyMap<number, number>;
export const standingOf = (q: Question, now: number, changed: Changed = new Map()): Standing => {
  if (q.held && q.held.until > now) return "held";
  if (!q.answer) return "open";
  if ((changed.get(q.answer.seq) ?? Infinity) <= now) return "changed";
  if (now - atMs(q.answer.at) > q.answer.good * DAY) return "old";
  return q.answer.came === 0 ? "nothing" : "known";
};

export interface Given {
  ask: string;
  // "yours": go and look. Anything else says what to go by instead.
  is: "yours" | "held" | "known" | "nothing";
  q: Question;
  // Ones worded nearly the same that are known already.
  close: Question[];
}
// Everything asked and told, folded. `given` is what each claim was told when it was made.
export const replay = (said: Said[], changed: Changed = new Map()): { questions: Question[]; given: Map<number, Given[]> } => {
  const by = new Map<string, Question>();
  const given = new Map<number, Given[]>();
  for (const s of said) {
    const at = atMs(s.at);
    if (s.is === "told") {
      s.rows.forEach((r, i) => {
        const mark = markOf(r.ask);
        const had = by.get(mark);
        by.set(mark, { ...(had ?? { id: `${s.seq}.${i + 1}`, mark, ask: r.ask, decides: "", for: null, saved: 0 }), held: null, answer: { ...r, by: s.by, at: s.at, day: s.day, seq: s.seq }, before: had?.answer && had.answer.says !== r.says ? { says: had.answer.says, by: had.answer.by, day: had.answer.day } : (had?.before ?? null) });
      });
      continue;
    }
    given.set(
      s.seq,
      s.ask.map((ask, i): Given => {
        const mark = markOf(ask);
        const had = by.get(mark);
        const is = had ? standingOf(had, at, changed) : "open";
        if (had && (is === "held" || is === "known" || is === "nothing")) {
          const q = { ...had, saved: had.saved + 1 };
          by.set(mark, q);
          return { ask, is, q, close: [] };
        }
        const q: Question = { ...(had ?? { id: `${s.seq}.${i + 1}`, mark, ask, answer: null, before: null, saved: 0 }), decides: s.decides || had?.decides || "", for: s.for ?? had?.for ?? null, held: { by: s.by, since: s.at, until: at + s.minutes * MINUTE } };
        by.set(mark, q);
        const close = [...by.values()].filter((x) => x.mark !== mark && ["known", "nothing"].includes(standingOf(x, at, changed)) && near(x.mark, mark)).slice(0, 2);
        return { ask, is: "yours", q, close };
      }),
    );
  }
  return { questions: [...by.values()], given };
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
export const answerWords = (a: Pick<Answer, "says" | "came" | "left">, n = 400): string => `${a.came === null ? "" : a.came === 0 ? "Nothing there. " : `${a.came} came of it. `}${clip(a.says, n)}${a.left ? ` Still not known: ${clip(a.left, 200)}` : ""}`.trim();
// What a claim is told: what to go and do first, then what nobody has to do again.
export const minutesAgo = (since: string, now: number): string => ((m) => (m < 1 ? "just now" : m < 90 ? `${m} min ago` : `${Math.round(m / 60)} hours ago`))(Math.round((now - atMs(since)) / MINUTE));
export const givenWords = (gs: Given[], now = Date.now()): string => {
  const yours = gs.filter((g) => g.is === "yours");
  const rest = gs.filter((g) => g.is !== "yours");
  return [
    yours.length ? `Yours to look into: ${yours.map((g) => `“${g.ask}”${g.q.answer ? ` (known once, out of date: ${answerWords(g.q.answer, 160)})` : ""}${g.close.length ? ` (close to ${g.close.map((c) => `“${c.ask}”: ${c.answer ? answerWords(c.answer, 120) : ""}`).join("; ")})` : ""}`).join(", ")}.` : "None of these needs looking into again.",
    ...rest.map((g) => `“${g.ask}”: ${g.is === "held" ? `${g.q.held?.by ?? "somebody"} took it ${minutesAgo(g.q.held?.since ?? "", now)} and is on it. Leave it to them, unless that was you.` : `known. ${g.q.answer ? answerWords(g.q.answer) : ""}`}`),
    ...(yours.length ? ["Say what came of each with found-out, all of them at once."] : []),
  ].join("\n");
};
