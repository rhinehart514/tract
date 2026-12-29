// A result in one sentence (docs/done.md step 8): "Dee replied, wants a call Thursday", "Sam paid $49".
// Read into who (a known person, by name or email), what came back (a reply, a call or booking, a
// payment with its amount, a signup, a no) and the copy it answers (named, or the latest that went to
// them). When any of it is unclear it asks one question with the choices, and never guesses. Pure.

import { addressOf } from "./relationships.ts";
import { currencyOf } from "./outcomes.ts";

export const SAID_KINDS = ["reply", "call", "booking", "payment", "signup", "no"] as const;
export type SaidKind = (typeof SAID_KINDS)[number];

export interface SaidPerson {
  id: number;
  name: string;
  email: string | null;
  // The copy that went to them last, if any: the ref a result about them answers by default.
  last: string | null;
}

// What the person picked after a question: who, what came back, or which copy.
export interface SaidChoice {
  who?: number;
  kind?: SaidKind;
  ref?: string;
}

export interface SaidAsk {
  field: "who" | "kind" | "ref";
  question: string;
  options: { label: string; value: string }[];
}

export type SaidRead =
  | { ok: true; who: SaidPerson; kind: SaidKind; value: number; currency: string | null; ref: string; on: string }
  | { ok: false; ask: SaidAsk };

export const SAID_WORDS: Record<SaidKind, string> = { reply: "A reply", call: "A call", booking: "A call booked", payment: "A payment", signup: "A signup", no: "A no" };

// What came back, by its words. The first that matches wins, so a payment beats the reply it came in.
const KINDS: [SaidKind, RegExp][] = [
  // "Paid" naming a plan or a tier ("the $49 paid plan") is a mention, not a payment.
  ["payment", /\b(paid|pays|bought|buys|purchased|subscribed|upgraded|payment|checked out|converted)\b(?!\s+(?:plan|plans|tier|tiers|version|account|accounts|user|users|seat|seats|option|options|feature|features|customer|customers))/i],
  ["no", /\b(said no|says no|not interested|no thanks|no thank you|declined|passed|pass(?:es)? on it|unsubscribed|isn't interested|is not interested|not a fit|turned (?:it|us) down)\b/i],
  ["booking", /\b(booked|scheduled|set up a call|put a call|on the calendar|calendly)\b/i],
  ["call", /\b(had a call|hopped on a call|got on a call|jumped on a call|we talked|talked to|spoke with|spoke to|on a call|demoed|had a demo)\b/i],
  ["signup", /\b(signed up|signs up|registered|joined|created an account|made an account|installed|started a trial|started the trial|trial)\b/i],
  ["reply", /\b(replied|replies|wrote back|answered|responded|got back|emailed back|dm'?d|messaged|reached out|said|says|asked|wants|loves|liked)\b/i],
];

// Every currency code results can carry (currencyOf, src/core/outcomes.ts), and a few words for them.
const MONEY = /(?:(CA\$|C\$|A\$|AU\$|\$|€|£|¥)\s?(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s?(usd|eur|gbp|cad|aud|jpy|chf|sek|nok|dkk|nzd|inr|brl|mxn|dollars|bucks|euros|pounds)\b)/i;
const amountOf = (s: string): { value: number; currency: string | null } | null => {
  const m = MONEY.exec(s);
  if (!m) return null;
  const value = Number((m[2] ?? m[3] ?? "").replace(/,/g, ""));
  if (!Number.isFinite(value) || value <= 0) return null;
  const word = (m[4] ?? "").toLowerCase();
  const currency = m[1] ? currencyOf(m[1]) : word === "dollars" || word === "bucks" ? "USD" : word === "euros" ? "EUR" : word === "pounds" ? "GBP" : word.toUpperCase() || null;
  return { value, currency };
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (s: string, word: string, caseSensitive = false) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(word)}(?=$|[^\\p{L}\\p{N}])`, caseSensitive ? "u" : "iu").test(s);

// Who a sentence is about: an email or a full name first; else a first name, capitalised as names are
// (so "will" never matches Will), unless the whole sentence is lower case.
export const whoIn = (sentence: string, people: SaidPerson[]): SaidPerson[] => {
  const email = addressOf(sentence);
  if (email) {
    const byEmail = people.filter((p) => addressOf(p.email) === email);
    if (byEmail.length) return byEmail;
  }
  const full = people.filter((p) => p.name.trim().includes(" ") && has(sentence, p.name.trim()));
  if (full.length) return full;
  const lower = sentence === sentence.toLowerCase();
  return people.filter((p) => {
    const first = p.name.trim().split(/\s+/)[0] ?? "";
    return first.length >= 2 && has(sentence, first, !lower);
  });
};

const label = (p: SaidPerson) => `${p.name}${p.email ? ` · ${p.email}` : ""}`;
const dayBefore = (today: string) => {
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const t = new Date(y, m - 1, d - 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

// `copy`: what went out, latest first (the choices when nothing went to them). `refs`: every copy id,
// so a sentence can name copy that went out by hand or by link.
// `now`: the full time it was said, so a reply told today sorts before an answer you send later today.
export const readSaid = (sentence: string, ctx: { people: SaidPerson[]; copy: { id: string; title: string }[]; refs?: string[]; today: string; now?: string }, choice: SaidChoice = {}): SaidRead => {
  const s = sentence.replace(/\s+/g, " ").trim();
  // Who.
  let who: SaidPerson | undefined;
  if (choice.who !== undefined) who = ctx.people.find((p) => p.id === choice.who);
  if (!who) {
    const found = whoIn(s, ctx.people);
    if (found.length === 1) who = found[0];
    else if (found.length > 1) {
      const first = found[0]?.name.trim().split(/\s+/)[0] ?? "them";
      return { ok: false, ask: { field: "who", question: `Which ${first}?`, options: found.map((p) => ({ label: label(p), value: String(p.id) })) } };
    } else
      return {
        ok: false,
        ask: { field: "who", question: ctx.people.length ? "Who was it? Nobody here goes by that name." : "Nobody's here yet. A find with a person on it, or copy that goes to someone, starts one.", options: ctx.people.slice(0, 6).map((p) => ({ label: label(p), value: String(p.id) })) },
      };
  }
  if (!who) return { ok: false, ask: { field: "who", question: "Who was it?", options: [] } };

  // What came back.
  // A word for what came back with a "not" before it ("hasn't paid", "never signed up") says nothing
  // came back: ask, never record the opposite.
  const hit = choice.kind ? null : KINDS.map(([k, re]) => ({ k, m: re.exec(s) })).find((x) => x.m);
  const negated = hit?.m ? /\b(not|never|no|hasn't|hasnt|hasn’t|didn't|didnt|didn’t|won't|wont|won’t|isn't|isn’t|yet to)\s+(?:\w+\s+){0,2}$/i.test(s.slice(0, hit.m.index)) && hit.k !== "no" : false;
  const kind = choice.kind ?? (negated ? undefined : hit?.k);
  const first = who.name.trim().split(/\s+/)[0] || who.name;
  if (!kind) return { ok: false, ask: { field: "kind", question: `What came back from ${first}?`, options: SAID_KINDS.map((k) => ({ label: SAID_WORDS[k], value: k })) } };
  const money = kind === "payment" ? amountOf(s) : null;
  // A payment with a number Cofork can't read as an amount is asked about, never recorded as one payment.
  if (kind === "payment" && !money && /\d/.test(s.replace(/\b(?:19|20)\d{2}-\d{2}-\d{2}\b/g, "")))
    return { ok: false, ask: { field: "kind", question: `How much did ${first} pay? Write it with its currency: "$49" or "49 EUR".`, options: [] } };

  // Which copy: named ("via launch-post", or a known id in the words), else the latest that went to them.
  // "via" or "ref" names a ref even when no copy has that id yet; recording catches a typo.
  const ids = new Set([...ctx.copy.map((c) => c.id), ...(ctx.refs ?? [])]);
  const via = /\b(via|ref|from|on|to)\s+([a-z0-9][a-z0-9-]*[a-z0-9])\b/i.exec(s);
  const named = via?.[2]?.toLowerCase();
  const inWords = [...ids].find((id) => id.includes("-") && has(s, id));
  const ref = choice.ref ?? (named && (ids.has(named) || /^(via|ref)$/i.test(via?.[1] ?? "")) ? named : (inWords ?? who.last));
  if (!ref)
    return {
      ok: false,
      ask: { field: "ref", question: `Nothing went to ${first} yet. Which copy did this come back through?`, options: ctx.copy.slice(0, 6).map((c) => ({ label: c.title.trim() || c.id, value: c.id })) },
    };

  return { ok: true, who, kind, value: money?.value ?? 1, currency: money?.currency ?? null, ref, on: /\byesterday\b/i.test(s) ? dayBefore(ctx.today) : (ctx.now ?? ctx.today) };
};
