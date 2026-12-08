// One thread per person (docs/done.md step 9): what they said, what went to them, what came back,
// the promises your copy made them, and who the thread waits on. Derived on read from the same
// evidence relationships use (src/core/relationships.ts); nothing here is stored or typed in. Pure:
// no Node imports, the app reads it too.

import { localDay } from "./dates.ts";

// A day of evidence, or a full time. Days compare as days; a full time compares to the minute.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const startOf = (on: string): number => {
  if (DAY.test(on)) {
    const [y, m, d] = on.split("-").map(Number) as [number, number, number];
    return new Date(y, m - 1, d).getTime();
  }
  const t = Date.parse(on);
  return Number.isNaN(t) ? 0 : t;
};
const dayOf = (on: string): string => (DAY.test(on) ? on : localDay(startOf(on)));

// What a thread entry is: they said something (a find), something went to them (copy), or a result
// came back tied to them. `order` settles two on the same day when one of them has no time: what
// they said comes before your answer, and what came back comes after it.
export type ThreadSide = "said" | "sent" | "back";
const ORDER: Record<ThreadSide, number> = { said: 0, sent: 1, back: 2 };

export interface Touch {
  side: ThreadSide;
  on: string;
}

// Whether a came after b. Both full times: by time. Otherwise by day, and on the same day by side.
export const after = (a: Touch, b: Touch): boolean => {
  if (!DAY.test(a.on) && !DAY.test(b.on)) return startOf(a.on) > startOf(b.on);
  const da = dayOf(a.on);
  const db = dayOf(b.on);
  return da !== db ? da > db : ORDER[a.side] > ORDER[b.side];
};

// ---- Who the thread waits on ----

// You told them and they haven't answered in this long: "no answer yet".
export const NO_ANSWER_HOURS = 24;

export interface Waiting {
  // "you": they answered and you haven't answered them. "them": you told them, and nothing came back
  // in NO_ANSWER_HOURS or more.
  on: "you" | "them";
  // The touch it waits from: their answer, or what you sent.
  since: string;
}

// `answers`: what they said or what came back that wants an answer (a find, a reply, a call). `heard`:
// anything at all from them, a payment too, which ends "no answer yet" without asking for a reply.
export const waitingOf = (t: { sent: Touch[]; answers: Touch[]; heard: Touch[]; repliedTo: boolean; now: number }): Waiting | null => {
  const latest = (xs: Touch[]) => xs.reduce<Touch | null>((m, x) => (!m || after(x, m) ? x : m), null);
  const sent = latest(t.sent);
  const answer = latest(t.answers);
  // They answered after your last word, or answered something with no word from you on record (a reply
  // to a public post): waiting on you. A first find from someone you never told is a find, not this.
  if (answer && (sent ? after(answer, sent) : t.repliedTo)) return { on: "you", since: answer.on };
  if (!sent) return null;
  const heard = latest(t.heard);
  if (heard && after(heard, sent)) return null;
  return (t.now - startOf(sent.on)) / 3_600_000 >= NO_ANSWER_HOURS ? { on: "them", since: sent.on } : null;
};

// ---- Promises ----

export interface Promised {
  // The sentence that promises, as it was written.
  says: string;
  // The day it's due (YYYY-MM-DD).
  due: string;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (from: Date, days: number) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, couple: 2, few: 3 };

// Someone committing to do something: "I'll", "we will", "will ship", "going to", or a thing that
// "ships" or "lands" on a day. A question ("Will you be around Friday?") is never a promise.
const COMMITS = /\b(i'll|i’ll|i will|we'll|we’ll|we will|i'm going to|i’m going to|we're going to|we’re going to|i am going to|we are going to|gonna|will (?:ship|send|have|get|share|follow|circle|loop|reply|be|add|fix|land|launch|release|push|post|email|write|let)|(?:ships|shipping|lands|landing|launches|launching|goes out|going out|coming|be out|be ready|be live))\b/i;

// The day a sentence names, counted from the day it was sent. Null when it names none.
export const dueOf = (sentence: string, sentOn: string): string | null => {
  const s = sentence.toLowerCase();
  const from = new Date(startOf(sentOn));
  if (/\b(today|tonight|later today|end of (?:the )?day|eod)\b/.test(s)) return ymd(from);
  if (/\btomorrow\b/.test(s)) return ymd(plus(from, 1));
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  // "Dec 12", "December 12th", "12 Dec".
  const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/.exec(s) ?? null;
  const dm = md ? null : /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/.exec(s);
  if (md || dm) {
    const mon = MONTHS.indexOf(((md ? md[1] : dm?.[2]) ?? "").slice(0, 3));
    const day = Number(md ? md[2] : dm?.[1]);
    if (mon >= 0 && day >= 1 && day <= 31) {
      let d = new Date(from.getFullYear(), mon, day);
      if (d < from) d = new Date(from.getFullYear() + 1, mon, day);
      return ymd(d);
    }
  }
  const inN = /\bin (a|an|one|two|three|four|five|six|seven|couple|few|\d+)(?: of)? (day|week)s?\b/.exec(s);
  if (inN) return ymd(plus(from, (NUMBER[inN[1] ?? ""] ?? Number(inN[1])) * (inN[2] === "week" ? 7 : 1)));
  if (/\bnext month\b/.test(s)) return ymd(plus(from, 30));
  if (/\bnext week\b/.test(s)) return ymd(plus(from, 7));
  // "this week", "end of the week", "by the weekend": the coming Friday (or the day itself, from Friday on).
  if (/\b(this week|end of (?:the )?week|by the weekend|this weekend)\b/.test(s)) return ymd(plus(from, Math.max(0, 5 - from.getDay())));
  // "Friday", "by Monday", "next Tuesday": the next one after the day it was sent.
  const wd = /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(s);
  if (wd) return ymd(plus(from, (WEEKDAYS.indexOf(wd[1] ?? "") - from.getDay() + 7) % 7 || 7));
  return null;
};

// The promises in a piece of copy: each sentence that commits to something and names when.
export const promisesIn = (body: string, sentOn: string): Promised[] => {
  const out: Promised[] = [];
  for (const raw of body.replace(/\{[^}]*\}/g, "").split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.replace(/\s+/g, " ").trim();
    if (!sentence || sentence.endsWith("?") || !COMMITS.test(sentence)) continue;
    const due = dueOf(sentence, sentOn);
    if (due) out.push({ says: sentence.length > 120 ? `${sentence.slice(0, 119)}…` : sentence, due });
  }
  return out;
};
