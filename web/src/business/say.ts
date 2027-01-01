// What a sentence typed on a business is: something to look at, a part to try another way, something to
// draw, or work for an agent. The first two need nobody, so they happen as you press Enter.

import type { Model } from "../../../src/core/operating.ts";
import { readAsk, readTweak } from "../../../src/core/view.ts";

export type Heard =
  | { is: "look"; id: string }
  | { is: "branch"; input: Record<string, unknown> }
  // On a drawing when one is picked, or a new one.
  | { is: "draw"; on: string | null; words: string }
  | { is: "work"; words: string };

const BUYER = /^(?:what if (?:we|i) )?(?:sell|sold|offer|try|pitch)\s+(?:it|this|them|that)?\s*(?:to|with|on)\s+(.{3,})$/i;
const DRAWS = /\b(when(ever)?|after|before|follow(ing)?[- ]?up|remind|thank|welcome|draft|write|send|reply|replies|email|text|message|invite|ask (them|people|buyers|customers|everyone|for|each)|every (day|week|month|time)|post|draw|set up|automate)\b/i;

export const hear = (text: string, m: Model, picked: string | null): Heard | null => {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return null;
  const part = m.parts.find((p) => p.id === picked) ?? null;
  const buyer = BUYER.exec(t)?.[1]?.replace(/[.?!]+$/, "").trim();
  if (buyer && !/\d/.test(buyer) && !/\b(other|my) (business|compan|shop)/i.test(buyer)) {
    const sells = m.parts.find((p) => p.kind === "offer")?.name ?? m.name;
    const name = buyer.charAt(0).toUpperCase() + buyer.slice(1);
    return { is: "branch", input: { name: name.slice(0, 60), buyer: name.slice(0, 120), find: `${name} who would want: ${sells}`.slice(0, 300) } };
  }
  const tweak = readTweak(t, m, picked);
  if (tweak) return { is: "look", id: part ? `${part.id}~${t}` : t };
  // A picked drawing is what the words change, unless they plainly ask about the whole business.
  const lens = readAsk(t).lens;
  if (part?.kind === "loop" && part.at && (DRAWS.test(t) || lens === "whole")) return { is: "draw", on: part.at, words: t };
  if (DRAWS.test(t) && !/^(why|what|who|where|how|which|show)\b/i.test(t) && lens !== "across") return { is: "draw", on: null, words: t };
  if (lens !== "whole") return { is: "look", id: t };
  return { is: "work", words: t };
};

// Worth asking, from how the business is now. Each one is answered at once.
export const worthAsking = (m: Model): string[] => {
  const sold = (m.money.sold.v ?? 0) > 0;
  return [
    ...(sold ? ["Double it without making more"] : []),
    ...(m.money.each.make.v === null ? ["Where does the money go"] : ["What's left after costs"]),
    "Try three different offers",
    ...(sold ? ["Why did sales change"] : []),
    "Who else would buy",
    "Use what works in my other businesses",
    "What can agents do without me",
  ];
};
