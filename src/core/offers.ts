// The product's offer: its promise, the groups of buyers it speaks to, its price and its offer line.
// A frame on the board can set its own promise, price or offer for the copy inside it (docs/adr/0023);
// GTM pages with offers of their own fold into such frames (docs/adr/0024).
//
// Named values: copy refers to facts and offer lines by name, `{fact-id}`, `{price}`, `{promise}`,
// `{offer}`, and they stay references in the file. They're filled in when the copy is read, checked,
// published or sent, so a price change reaches every word that names it.

import type { Audience, Offer } from "./types.ts";

// The offer lines copy reads, with the product's groups of buyers.
export interface OfferLines {
  promise: string;
  offer: string;
  price: string;
  audiences: Audience[];
}

export const linesOf = (o: Pick<Offer, "primaryPromise" | "offer" | "price" | "audiences">): OfferLines => ({ promise: o.primaryPromise, offer: o.offer, price: o.price, audiences: o.audiences });

// ------------------------------------------------------------------ named values

export interface NamedValue {
  id: string;
  text: string;
}

const LINES = ["price", "promise", "offer"] as const;

// Every value copy can name: the facts by id, then the offer lines (`{price}`). A fact that already has
// an id like `price.home` keeps it: facts come first. Blank lines aren't values, so naming one is caught.
export interface ValueSource {
  claims: { id: string; text: string }[];
  primaryPromise: string;
  offer: string;
  price: string;
}
export const namedValues = (o: ValueSource): NamedValue[] =>
  [...o.claims.map((c) => ({ id: c.id, text: c.text })), ...LINES.map((k) => ({ id: k, text: k === "promise" ? o.primaryPromise : o[k] }))].filter((v) => v.text.trim());

// The values a text names, each once, in the order it names them: what an approval keeps a copy of,
// so a change to any of them later asks for a fresh look.
export const citedValues = (text: string, values: NamedValue[]): NamedValue[] => {
  const out: NamedValue[] = [];
  for (const m of text.matchAll(/\{([a-z0-9_.-]+)\}/gi)) {
    const v = values.find((x) => x.id === m[1]);
    if (v && !out.some((x) => x.id === v.id)) out.push(v);
  }
  return out;
};
