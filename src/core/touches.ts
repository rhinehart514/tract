// Which parts of the product a typed sentence is about, from the names, addresses and words already on
// the picture (./picture.ts), and which stand on those. Plain matching, no model: what it can't place it
// says it can't, and the agent that takes the work looks for itself. Pure.

import { isOurs, type Piece } from "./picture.ts";
import { wordsIn } from "./productparts.ts";

export interface Touches {
  // What the words name.
  on: Piece[];
  // What stands on those, so a change there may reach it.
  may: Piece[];
}
// Other ways people say what code calls something else. `is`: words a part's own name or key has.
const ALSO: { said: RegExp; is: RegExp }[] = [
  { said: /\b(home ?page|front ?page|landing( page)?|hero|main page)\b/i, is: /^home$/ },
  { said: /\b(log ?ins?|log(ging)? in|sign(ing)?[ -]?(in|up)s?|passwords?|accounts?)\b/i, is: /^(sign-in|code:auth|account)$/ },
  { said: /\b(pric(e|es|ing)|charg(e|es|ing)|plans?|check ?out|pay(s|ing|ments?)?|subscriptions?|billing|refunds?|\$\s?\d)/i, is: /(billing|pric|checkout|payment|subscription|stripe)/i },
  { said: /\be-?mails?\b/i, is: /^(code:email|service:(Resend|Postmark|SendGrid|Mailgun))$/ },
  { said: /\b(terms|privacy|legal)\b/i, is: /^legal$/ },
  { said: /\b(settings?|preferences?|profile)\b/i, is: /^(setting|settings|profile)$/ },
];
const COMMON = new Set("a an and are as at be by can for from get give how i in into is it its let make more my new no not of on one or our out over page pages put so some that the them there these they this to up us use user want we when with you your add change fix show hide move remove app site website screen button people person should work thing".split(" "));
const clean = (s: string): string[] => wordsIn(s).filter((w) => w.length > 2 && !COMMON.has(w));
const MOST = 4;

export const touchesOf = (text: string, pieces: readonly Piece[]): Touches => {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return { on: [], may: [] };
  const said = new Set(clean(t));
  const low = t.toLowerCase();
  // A word many parts have in their names says little about which one is meant.
  const named = new Map(pieces.map((p) => [p.key, new Set(clean(p.name))]));
  const often = new Map<string, number>();
  for (const ws of named.values()) for (const w of ws) often.set(w, (often.get(w) ?? 0) + 1);
  const score = (p: Piece): number => {
    const own = [...(named.get(p.key) ?? [])];
    let n = 0;
    // Its whole name, as written.
    if (p.name.length > 2 && new RegExp(`(^|\\W)${p.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|\\W)`).test(low)) n = 3;
    const hits = own.filter((w) => said.has(w));
    if (own.length && hits.length === own.length) n = Math.max(n, 2.5);
    else if (hits.length) n = Math.max(n, hits.reduce((s, w) => s + 1 / (often.get(w) ?? 1), 0) * 1.4);
    // Its address, as typed: "/orders".
    if (p.at.some((a) => a.length > 1 && !a.includes("[") && low.split(/[\s,]+/).includes(a.toLowerCase()))) n = 3;
    // Words that are on it.
    const words = p.page?.words;
    if (words) for (const w of [words.button, words.head, words.price]) if (w.length > 2 && low.includes(w.toLowerCase())) n = Math.max(n, w === words.price ? 2 : 4);
    for (const a of ALSO) if (a.said.test(t) && a.is.test(p.key)) n = Math.max(n, 2);
    return n;
  };
  const found = pieces.map((p) => ({ p, n: score(p) })).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n);
  const best = found[0]?.n ?? 0;
  const on = found.filter((x) => x.n >= best * 0.65).slice(0, MOST).map((x) => x.p);
  const keys = new Set(on.map((p) => p.key));
  const may = pieces.filter((p) => !keys.has(p.key) && isOurs(p) && p.on.some((k) => keys.has(k) && !pieces.find((x) => x.key === k)?.all));
  return { on, may };
};
