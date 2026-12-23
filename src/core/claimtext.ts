// How text relates to claims. Agents cite claims as {claim.id}; people write
// plain figures. Either way, every figure must map to a claim, and every claim a
// copy uses must be verified before the copy can be approved.

import type { Claim, ClaimUse } from "./types.ts";

const CITE = /\s*\{([a-z0-9_.-]+)\}/gi;
// A figure: "$295", "1,000", "$1,295.50", "40%", "$25/month". Commas only between groups of three
// digits and a point only before more digits, so the comma or full stop after "$295, and" isn't part of it.
const FIGURE = /\$?\d+(?:,\d{3})*(?:\.\d+)?%?(?:\/\w+)?/g;

// Turn {claim.id} into words. A tag after a sentence that already says the claim is a
// footnote and goes; anywhere else it stands in for the claim's text. Unknown ids stay
// visible so a check catches them. Named values ({price}, {promise}) render the same way.
export const renderCitations = (text: string, claims: Pick<Claim, "id" | "text">[]): string =>
  text
    .replace(CITE, (m, id: string, at: number, all: string) => {
      const c = claims.find((x) => x.id === id);
      if (!c) return m;
      const sentence = all.slice(0, at).split(/(?<=[.!?])\s+|\n+/).at(-1) ?? "";
      // A footnote closes a sentence that already says the claim; a tag after "is" or ":" stands in for it.
      const closes = /^\s*([.!?]|$|\n)/.test(all.slice(at + m.length)) && !/[:,]\s*$|\b(is|are|that|says?)\s*$/i.test(sentence);
      return closes && saysMost(words(sentence), words(c.text)) ? "" : `${/^\s*/.exec(m)?.[0] ?? ""}${c.text}`;
    })
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/(?<!\.)\.\.(?!\.)/g, ".")
    .replace(/[ \t]{2,}/g, " ");

// A sentence says most of a claim: at least three of its words and 40% of them.
const saysMost = (sentence: Set<string>, claim: Set<string>): boolean => {
  const shared = [...claim].filter((w) => sentence.has(w)).length;
  return shared >= 3 && shared / claim.size >= 0.4;
};

export const citedIds = (text: string): string[] => [...new Set([...text.matchAll(CITE)].map((m) => m[1] ?? ""))].filter(Boolean);

// Claims a text uses, by citation or by repeating a claim's figure.
export const claimsUsed = (text: string, claims: Claim[]): ClaimUse[] => {
  const uses = new Map<string, ClaimUse>();
  for (const id of citedIds(text)) {
    const c = claims.find((x) => x.id === id);
    if (c) uses.set(id, { claimId: id, status: c.status, how: "cited" });
  }
  const rendered = renderCitations(text, claims);
  // Figures you wrote yourself (not ones a cited claim brought in) point at the claim that has them.
  for (const f of text.replace(CITE, " ").match(FIGURE) ?? []) {
    const c = claims.find((x) => hasFigure(x.text, f));
    if (c && !uses.has(c.id)) uses.set(c.id, { claimId: c.id, status: c.status, how: "matched" });
  }
  // Said word for word: the claim itself.
  const flat = plainWords(rendered);
  for (const c of claims) if (!uses.has(c.id) && plainWords(c.text).length > 0 && flat.includes(plainWords(c.text))) uses.set(c.id, { claimId: c.id, status: c.status, how: "matched" });
  // A sentence that says most of what a claim says uses it, even in other words.
  const sentences = rendered.split(/(?<=[.!?])\s+|\n+/).map(words);
  for (const c of claims) {
    if (uses.has(c.id)) continue;
    const want = words(c.text);
    if (want.size < 3) continue;
    // Most of what the claim says (40% of its words, at least three): better to ask than to let it through.
    if (sentences.some((s) => saysMost(s, want))) uses.set(c.id, { claimId: c.id, status: c.status, how: "paraphrased" });
  }
  return [...uses.values()];
};

// A fact whose only proof is prose (a README, a doc) is something you wrote, not something
// the code shows. It can still be true; it just isn't proven.
export const writtenOnly = (c: Pick<Claim, "anchor">): boolean => /\.(md|mdx|markdown|txt|rst)$/i.test(c.anchor && "path" in c.anchor ? c.anchor.path : "");

// Does the text use any quote's words: two meaningful words from the same quote?
export const sharesWords = (text: string, quotes: string[]): boolean => {
  const mine = words(text);
  return quotes.some((q) => [...words(q)].filter((w) => mine.has(w)).length >= 2);
};

// Text as plain lowercase words, for spotting a claim said word for word.
const plainWords = (s: string): string => s.toLowerCase().replace(/[^a-z0-9$%]+/g, " ").trim();

// A sentence about the same thing as a fact, where one says never/no/not and the other
// doesn't. Words can't prove a contradiction; this only asks a person to look.
const NEGATION = /\b(never|no|not|without|none|nobody|nothing|cannot|can't|don't|doesn't|won't|isn't|aren't)\b/i;
// What someone told you, said back to them ("You said clients approve in Slack"), claims nothing about the
// product. With a no, a but or a we in it, it may be answering them, so it still gets a look.
const THEIR_WORDS = /^you (said|say|wrote|mentioned|asked)\b/i;
const ANSWERS = /\b(but|we|we're|our|ours|i|i'm|my)\b/i;
const saidBack = (s: string): boolean => {
  const around = s.replace(/[“"][^”"]*[”"]/g, "");
  return THEIR_WORDS.test(s) && !ANSWERS.test(around) && !NEGATION.test(around);
};
// `ignore`: words every sentence shares, like the product's name; they don't make two sentences about the same thing.
// `own`: what the product already says it is (its promise, its offer); a sentence of it said again is yours, not a contradiction.
export const mayContradict = (text: string, claims: Claim[], ignore: string[] = [], own: string[] = []): { claim: Claim; sentence: string }[] => {
  const skip = new Set(ignore.flatMap((x) => [...words(x)]));
  const mine = own.map(plainWords).filter(Boolean);
  // A sentence that states one of your facts word for word is that fact, not a contradiction; one that's
  // part of your own promise or offer is what you already stand behind.
  const stated = (s: string) => claims.some((c) => plainWords(c.text).length > 0 && plainWords(s).includes(plainWords(c.text))) || (plainWords(s).length > 0 && mine.some((m) => ` ${m} `.includes(` ${plainWords(s)} `)));
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s && !stated(s) && !saidBack(s));
  return claims.flatMap((c) => {
    const want = new Set([...words(c.text)].filter((w) => !skip.has(w)));
    // The sentence that shares the most with the fact, so the warning names the right pair.
    const best = sentences
      .map((s) => ({ s, shared: [...want].filter((w) => words(s).has(w)).length }))
      .filter((x) => x.shared >= 2)
      .sort((a, b) => b.shared - a.shared)[0];
    // Saying most of the fact again is a restatement, not a contradiction.
    const restates = best && best.shared / Math.max(want.size, 1) >= 0.6;
    return best && !restates && NEGATION.test(best.s) !== NEGATION.test(c.text) ? [{ claim: c, sentence: best.s }] : [];
  });
};

// The words that carry meaning: lowercase, without little words or possessives.
const LITTLE = new Set("the a an and or but of to in on at for with by from as is are was were be been it its this that these those your our their my we you they i me us them can will just only every each any all no not".split(" "));
const words = (s: string): Set<string> =>
  new Set(
    s
      .toLowerCase()
      .replace(/['’]s\b/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !LITTLE.has(w)),
  );

// Names in a text that nothing known mentions: a product, a tool or a customer you'd be claiming.
const COMMON = new Set("I Hi Hey Thanks Thank Dear Best Cheers Regards PS Changelog Join Try Get Start Sign Book Read See Learn Meet Meeting Introducing Ask Tell Show Launch New Free Today Now Here Why How What When Who Your Our We You Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December AI API".split(" "));
export const unknownNames = (text: string, known: string[]): string[] => {
  const all = known.join(" ").toLowerCase();
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
    const tokens = sentence.split(/\s+/);
    tokens.forEach((t, i) => {
      const w = t.replace(/^[^A-Za-z]+|[^A-Za-z0-9]+$/g, "");
      if (i === 0 || !/^[A-Z][A-Za-z0-9]+$/.test(w) || COMMON.has(w)) return;
      if (!all.includes(w.toLowerCase())) out.add(w);
    });
  }
  return [...out];
};

// Figures no claim and no evidence backs. Evidence (what the buyer said) counts as backing.
// Only numbers someone could check count: a price, a count, a percentage. Dates, years and version
// numbers aren't claims (a changelog's "Dec 2" needs no fact behind it), and neither are the numbers
// that only order things: a list's "1." or "2)", "step 3", "3rd", a time like "9am" or "3:12", digits
// inside a name (B2B, Web3, v2) or "24/7". A how-to reply always has numbered steps.
const NOT_CLAIMS = [
  // A link is an address, not a claim: its digits (a ref, an id, a port) say nothing about the product.
  /https?:\/\/[^\s)>\]<"']+/gi,
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b/gi,
  /\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s+\d{4})?\b/gi,
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
  /\bv?\d+\.\d+\.\d+\b/gi,
  /\b(?:19|20)\d{2}\b/g,
  // A list's own numbering, at the start of a line: "1.", "2)", "(3)", "#4", "Step 5:".
  /^[ \t>*-]*(?:\(?\d{1,3}[.)](?!\d)|#\d{1,3}\b|step\s+\d{1,3}\b\s*[:.)-]?)/gim,
  /\b[a-z]+\d[\w]*\b/gi,
  // A name that starts with digits: 10DLC, 2FA, 3DS. Units stay figures: 10GB, 5K, 200MS.
  /\b\d+(?!(?:[KMGTP]B|MS|HZ|[KMG]HZ|KG|KM|KW|MW|HRS?|MINS?|X)\b)[A-Z]{2,}\d*\b/g,
  /\b\d+(?:st|nd|rd|th)\b/gi,
  /\b(?:week|day|step|stage|phase|part|round|no\.?|#)\s*\d+\b/gi,
  /\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b/gi,
  /\b\d{1,2}:\d{2}\b/g,
  /\b24\/7\b/g,
];
export const unbackedFigures = (text: string, backing: string[]): string[] => {
  const joined = backing.join(" ");
  const claims = NOT_CLAIMS.reduce((t, re) => t.replace(re, " "), text);
  return [...new Set(claims.match(FIGURE) ?? [])].filter((f) => !hasFigure(joined, f));
};

// Numbers on a card or in copy with no trail: no fact, result, reading or offer line has them, and
// the text doesn't mark them as a guess. A "top 10" on a card is a rank, not a figure either.
// Words that say a number is a guess, a goal or a forecast: an assumption, which is its own trail.
export const ASSUMED = /\b(assum\w*|guess\w*|estimat\w*|est\.|forecast\w*|goal|target|aim(?:ing)?|hope|maybe|roughly|ballpark)\b|~\s*\$?\d/i;
export const untracedFigures = (text: string, trail: string[]): string[] => (ASSUMED.test(text) ? [] : unbackedFigures(text.replace(/\btop\s*\d+\b/gi, " "), trail));

// Named values left as they were written after every one was filled in: `{price}` with no price, an id
// no fact has, or a template's `{item.ask}` that an item doesn't fill. The words would go out with braces in them.
export const unfilled = (rendered: string): string[] => [...new Set([...rendered.matchAll(/\{([a-z0-9_.-]+)\}/gi)].map((m) => `{${m[1] ?? ""}}`))];

// The same figure as a whole number, not part of another ("3" isn't in "2023" or "30").
const hasFigure = (text: string, figure: string): boolean => {
  const bare = (x: string) => x.replace(/(\d),(\d)/g, "$1$2");
  const f = bare(figure).replace(/^\$/, "").replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  return new RegExp(`(?<![\\w.,])\\$?${f}(?![\\w%])`).test(bare(text));
};

// Words without the quote marks around them, so wrapping them in new ones never doubles up:
// a quote card labelled "Who's hiring?" reads “Who's hiring?”, not “"Who's hiring?"”.
export const unquote = (text: string): string => text.trim().replace(/^["“”„«»]+\s*/, "").replace(/\s*["“”«»]+$/, "");

// A fact as a person reads it in a title or a line of output: its words, in quotes, cut near
// `max` characters at a word. Never its id.
export const quoted = (text: string, max = 80): string => {
  const t = unquote(text.replace(/\s+/g, " "));
  if (t.length <= max) return `“${t}”`;
  const cut = t.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return `“${(at > max / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:.]+$/, "")}…”`;
};

// A fact's proof as a reader sees it: the words, not the PHP, HTML or markdown around them,
// cut at a word near 170 characters.
export const excerpt = (raw: string | null): string => {
  if (!raw) return "";
  // Proof read from code: show the words a visitor would see, not the PHP or HTML around them.
  const t = raw
    .replace(/<\?[\s\S]*?(\?>|$)/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/<[^>]*$/, "")
    .replace(/^[-*\s]+/, "")
    .replace(/\*\*|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= 170) return t;
  const cut = t.slice(0, 170);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
};
