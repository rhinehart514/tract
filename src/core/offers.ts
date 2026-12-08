// An offer per GTM (docs/adr/0013). The product has a base offer: its promise, the groups of buyers it
// speaks to, its price and its offer line. Each GTM can override any of them; whatever it leaves alone
// comes from the base. Copy on a GTM is checked against that GTM's offer.
//
// Named values: copy refers to facts and offer lines by name, `{fact-id}`, `{price}`, `{price.<gtm>}`,
// `{promise}`, `{offer}`, and they stay references in the file. They're filled in when the copy is read,
// checked, published or sent, so a price change reaches every word that names it.

import type { Audience, Offer } from "./types.ts";

export const OFFER_FIELDS = ["promise", "audiences", "price", "offer"] as const;
export type OfferField = (typeof OFFER_FIELDS)[number];

// What a GTM sets for itself, as the file holds it. Audiences are subject ids.
export interface OfferOverride {
  promise?: string;
  audiences?: string[];
  price?: string;
  offer?: string;
}

// A GTM's offer with the base filled in. `own`: the fields this GTM sets itself.
export interface GtmOffer {
  id: string;
  name: string;
  promise: string;
  offer: string;
  price: string;
  audiences: Audience[];
  own: OfferField[];
}

export interface BaseOffer {
  promise: string;
  offer: string;
  price: string;
  audiences: Audience[];
}

// The fields an override really sets: blank words and an empty list of groups leave the base in place.
export const ownFields = (o: OfferOverride | undefined): OfferField[] =>
  !o ? [] : OFFER_FIELDS.filter((f) => (f === "audiences" ? (o.audiences?.length ?? 0) > 0 : Boolean(o[f]?.trim())));

// A GTM's offer: its own fields, the base's for the rest. Audience ids name subjects; one that names
// nothing (merged away, deleted) still counts, under its id.
export const resolveGtm = (base: BaseOffer, page: { id: string; name: string; offer?: OfferOverride }, groups: { id: string; name: string }[]): GtmOffer => {
  const o = page.offer ?? {};
  const own = ownFields(o);
  const has = (f: OfferField) => own.includes(f);
  return {
    id: page.id,
    name: page.name,
    promise: has("promise") ? (o.promise ?? "").trim() : base.promise,
    offer: has("offer") ? (o.offer ?? "").trim() : base.offer,
    price: has("price") ? (o.price ?? "").trim() : base.price,
    audiences: has("audiences") ? (o.audiences ?? []).map((id): Audience => ({ id, who: groups.find((g) => g.id === id)?.name ?? base.audiences.find((a) => a.id === id)?.who ?? id })) : base.audiences,
    own,
  };
};

// The fields a GTM sets that really differ from main's: what it changes. A branch pins main's buyers
// (and may pin more), so main stays one variable; a field it sets to main's own value isn't its own.
// `main`: main's offer as resolved; null or the same GTM, and every field it sets counts.
type OfferView = { promise: string; offer: string; price: string; audiences: { id: string; who: string }[]; own: OfferField[] };
const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();
export const ownVsMain = (g: OfferView, main: OfferView | null): OfferField[] => {
  if (!main || main === g) return g.own;
  return g.own.filter((f) => {
    if (f === "audiences") {
      // By who they are, as Compare shows them: the same groups under the same names are main's.
      const key = (a: { who: string }) => a.who.replace(/\s+/g, " ").trim().toLowerCase();
      const mine = [...new Set(g.audiences.map(key))].sort();
      const theirs = [...new Set(main.audiences.map(key))].sort();
      return mine.length !== theirs.length || mine.some((id, i) => id !== theirs[i]);
    }
    return !same(g[f], main[f]);
  });
};

// The offer as one GTM sees it: its promise, offer line, price and groups of buyers in place of the
// base's. A GTM that sets nothing (or none named) sees the base.
export const offerOn = (o: Offer, gtm: string | null | undefined): Offer => {
  const g = gtm ? o.gtms.find((x) => x.id === gtm) : undefined;
  if (!g || !g.own.length) return o;
  return { ...o, primaryPromise: g.promise, offer: g.offer, price: g.price, audiences: g.audiences };
};

// The audiences a GTM chose for itself, by subject id: copy on it with no group of its own is for these.
export const ownAudiences = (o: Offer, gtm: string | null | undefined): string[] => {
  const g = gtm ? o.gtms.find((x) => x.id === gtm) : undefined;
  return g?.own.includes("audiences") ? g.audiences.map((a) => a.id) : [];
};

// What an offer proposal changes, line by line: each as it reads now (on the GTM it names, the base
// filled in) and as accepting would make it. `named`: groups of buyers by subject id.
export const offerLines = (
  change: { gtm?: string; message?: string; buyer?: string; offer?: string; price?: string; audiences?: string[] },
  o: Pick<Offer, "primaryPromise" | "offer" | "price" | "audiences" | "gtms">,
  named: ReadonlyMap<string, string> = new Map(),
): { label: string; was: string; now: string }[] => {
  const g = change.gtm ? o.gtms.find((x) => x.id === change.gtm) : undefined;
  const lines: { label: string; was: string; now: string }[] = [];
  if (change.message) lines.push({ label: "Promise", was: g?.promise ?? o.primaryPromise, now: change.message });
  if (change.buyer) lines.push({ label: "Buyer", was: o.audiences.find((a) => a.id === "default")?.who ?? "", now: change.buyer });
  if (change.offer) lines.push({ label: "Offer line", was: g?.offer ?? o.offer, now: change.offer });
  if (change.price) lines.push({ label: "Price", was: g?.price ?? o.price, now: change.price });
  if (change.audiences?.length) lines.push({ label: "Groups of buyers", was: (g?.audiences ?? []).map((a) => a.who).join(", "), now: change.audiences.map((a) => named.get(a) ?? a).join(", ") });
  return lines;
};

// An offer proposal in a few words, saying what it changes: "New price: $49 a month", "New promise and
// price", "On “PTA-first”: new price: $99". The lines themselves show before and after beside it.
export const offerTitle = (lines: { label: string; now: string }[], gtm: string | null): string => {
  const names = lines.map((l) => l.label.toLowerCase());
  const what = !lines.length
    ? "a change to the offer"
    : lines.length === 1
      ? `new ${names[0]}: ${lines[0]?.now ?? ""}`
      : `new ${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const said = gtm ? `On “${gtm}”: ${what}` : what;
  return said.charAt(0).toUpperCase() + said.slice(1);
};

// ------------------------------------------------------------------ named values

export interface NamedValue {
  id: string;
  text: string;
}

const LINES = ["price", "promise", "offer"] as const;

// Every value copy can name, for copy on `gtm`: the facts by id, then the offer lines of the GTM it's
// on (`{price}`), then each GTM's by its id (`{price.landlords}`). A fact that already has an id like
// `price.home` keeps it: facts come first. Blank lines aren't values, so naming one is caught.
export interface ValueSource {
  claims: { id: string; text: string }[];
  primaryPromise: string;
  offer: string;
  price: string;
  gtms: GtmOffer[];
}
export const namedValues = (o: ValueSource, gtm: string | null | undefined): NamedValue[] => {
  const g = gtm ? o.gtms.find((x) => x.id === gtm) : undefined;
  const here = g?.own.length ? { primaryPromise: g.promise, offer: g.offer, price: g.price } : o;
  const line = (x: { price: string; primaryPromise?: string; promise?: string; offer: string }, k: (typeof LINES)[number]) => (k === "promise" ? (x.primaryPromise ?? x.promise ?? "") : x[k]);
  return [
    ...o.claims.map((c) => ({ id: c.id, text: c.text })),
    ...LINES.map((k) => ({ id: k, text: line(here, k) })),
    ...o.gtms.flatMap((g) => LINES.map((k) => ({ id: `${k}.${g.id}`, text: line(g, k) }))),
  ].filter((v) => v.text.trim());
};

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
