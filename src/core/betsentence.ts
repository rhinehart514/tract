// The bet as one sentence with blanks: "I'm betting [who] will [verb] [what]. … if fewer than [n]
// [verb], I stop." The verb is the founder's: "pay" for a paid product, "install" or "star" for a
// free one. Pure, so the app writes the bet's words and reads them back the same way, and tests
// can hold it to that.

import type { Bet } from "./types.ts";
import type { OutcomeKind } from "./outcomes.ts";
import { bindingOf, kindsOf } from "./binding.ts";

// Each verb the sentence reads, and how its stop rule counts: "3 paying", "50 installs".
const NOUN: Record<string, string> = {
  pay: "paying",
  buy: "buyers",
  install: "installs",
  download: "downloads",
  star: "stars",
  "sign up": "sign-ups",
  subscribe: "subscribers",
  join: "members",
  book: "bookings",
  donate: "donors",
  reply: "replies",
  visit: "visitors",
  use: "users",
};
export const BET_VERBS = Object.keys(NOUN);

// The verb a count's kind reads as, for a bet with no words yet.
const KIND_VERB: Partial<Record<OutcomeKind, string>> = { payment: "pay", donation: "donate", install: "install", signup: "sign up", subscriber: "subscribe", booking: "book", reply: "reply", visit: "visit" };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase().replace(/^will\s+/, "");

// "Agencies" reads as "agencies" mid-sentence; a name stays as it is: "Buffalo-area parents",
// "New York founders", "iOS developers", "VPS owners".
export const midSentence = (who: string): string => {
  const [first = "", second = ""] = who.split(/\s+/);
  if (!/^[A-Z][a-z]+$/.test(first) || /^[A-Z]/.test(second)) return who;
  return who.charAt(0).toLowerCase() + who.slice(1);
};
// The start of the stored sentence: "agencies" → "Agencies"; "iOS developers" stays.
const sentenceStart = (s: string): string => (/^[a-z](?![A-Z])/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// The verb a new bet starts from: its count's kind, else "pay".
export const verbOfKind = (bet: Pick<Bet, "primary" | "test" | "binding"> | null | undefined): string => KIND_VERB[kindsOf(bindingOf(bet))[0] ?? "other"] ?? "pay";

export type BetParts = { who: string; verb: string; what: string; pass: string };

// The bet's words read back into the sentence's blanks, or null when they don't read that way
// (a bet written as one line: "Weekly visitors double by March"), which keeps its one blank.
export const readBet = (bet: Pick<Bet, "says" | "test" | "primary" | "binding"> | null | undefined): BetParts | null => {
  const says = (bet?.says ?? "").trim();
  const pass = bet?.test?.pass ?? "";
  if (!says) {
    const verb = verbOfKind(bet);
    return { who: "", verb, what: "", pass: passShown(pass, verb) };
  }
  const kindVerb = bet ? verbOfKind(bet) : "pay";
  // "Pay" always reads (the sentence's first shape); any other verb only when the stop rule agrees
  // with it, so a one-line bet that happens to hold "use" isn't cut in two.
  const fits = (verb: string) => verb === "pay" || !pass.trim() || kindVerb === verb || new RegExp(`\\b${esc(NOUN[verb] ?? verb)}\\b|\\bwho ${esc(verb)}\\b`, "i").test(pass);
  let best: { at: number; who: string; verb: string; what: string } | null = null;
  for (const verb of BET_VERBS) {
    if (!fits(verb)) continue;
    const m = new RegExp(`^(.+?)\\s+(?:will\\s+)?${esc(verb).replace(" ", "\\s+")}\\s+(.+)$`, "i").exec(says);
    if (m && (best === null || (m[1] ?? "").length < best.at)) best = { at: (m[1] ?? "").length, who: m[1] ?? "", verb, what: m[2] ?? "" };
  }
  if (!best) return null;
  return { who: midSentence(best.who), verb: best.verb, what: best.what, pass: passShown(pass, best.verb) };
};

// The bet's words from its blanks: "Agencies pay $39/mo for approvals". Null until who, the verb
// and what are all there: half a sentence stays a draft, never the bet.
export const betSays = (who: string, verb: string, what: string): string | null => {
  const [w, v, x] = [who.trim(), norm(verb), what.trim()];
  return w && v && x ? `${sentenceStart(w)} ${v} ${x}` : null;
};

// The stop rule as the sentence shows it: "3 paying agencies" reads "3 agencies" in "if fewer than
// 3 agencies pay"; "50 installs" reads "50" in "if fewer than 50 install".
export const passShown = (pass: string, verb: string): string => {
  const v = norm(verb);
  if (v === "pay") return pass.replace(/\s*\bpaying\b\s*/i, " ").trim();
  const noun = NOUN[v];
  const out = pass.replace(new RegExp(`\\s+who\\s+${esc(v)}$`, "i"), "");
  return (noun ? out.replace(new RegExp(`\\s*\\b${esc(noun)}\\b\\s*`, "i"), " ") : out).trim();
};
// And stored, so its kind can be read from it: "3" → "3 paying", "50" → "50 installs",
// "50 devs" → "50 devs who install".
export const passStored = (text: string, verb: string): string => {
  const v = norm(verb) || "pay";
  const m = /^(\d+)\s*(.*)$/.exec(text.trim());
  if (!m) return text.trim();
  const [, n, rest = ""] = m;
  if (v === "pay") return rest ? `${n} paying ${rest.replace(/^paying\s+/i, "")}` : `${n} paying`;
  const noun = NOUN[v];
  if (!rest) return `${n} ${noun ?? `who ${v}`}`;
  return noun && new RegExp(`\\b${esc(noun)}\\b`, "i").test(rest) ? `${n} ${rest}` : `${n} ${rest} who ${v}`;
};

// A bet is written once it says what has to be true, the number that stops it and by when. Until
// then it's a draft the home keeps offering to finish.
export const betWritten = (bet: Pick<Bet, "says" | "test"> | null | undefined): boolean => Boolean(bet?.says.trim() && bet.test?.pass.trim() && bet.test.by);
// What a draft still needs, in a few words, or null when it's written.
export const betMissing = (bet: Pick<Bet, "says" | "test"> | null | undefined): string | null => {
  if (!bet?.says.trim()) return "what has to be true";
  const pass = Boolean(bet.test?.pass.trim());
  const by = Boolean(bet.test?.by);
  return pass && by ? null : !pass && !by ? "the stop rule and its date" : !pass ? "the stop rule" : "the date you'll decide by";
};
