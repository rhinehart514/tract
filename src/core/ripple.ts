// The ripple (docs/explorations/visual-canvas.md, section 3): what one change to a named value does to every
// piece of copy that names it. Its words before and after with every value filled in, how it fits its
// frame, whether its approval lapses, and the checks it fails with the new words. Pure, so the app runs it
// on every keystroke in a value card and the MCP returns the same thing with an agent's proposal.
//
// It mirrors how the server fills copy in (src/truth/assets.ts): the values copy on a GTM can name come
// from `namedValues`, a GTM's own offer line replaces the product's (`resolveGtm`), and an approval keeps
// what each value said, so a value that reads differently afterwards lapses it.

import { countedFit, type FrameFit, type NamedValueId } from "./cards.ts";
import { knownOf, checkCopy } from "./checks.ts";
import { renderCitations } from "./claimtext.ts";
import { DEFAULT_FRAME, type FrameId } from "./distribution.ts";
import { citedValues, namedValues, offerOn, type GtmOffer, type NamedValue, type OfferField } from "./offers.ts";
import { ASSET_CHANNEL, type Architecture, type Asset, type Offer } from "./types.ts";

// One change to one named value. `gtm`: the GTM whose own offer line it sets (a person's edit on a value
// card, as Compare writes it); null or absent changes the product's, which every GTM that sets nothing
// of its own follows. A fact (`fact:<id>`) is the product's, whatever the GTM.
export interface NamedValueChange {
  value: NamedValueId;
  to: string;
  gtm?: string | null;
}

export interface RippleCopy {
  asset: string;
  // The board card that shows it, and the frame it's drawn in; null when no card on the board shows it.
  card: string | null;
  frame: FrameId;
  // Its words with every value filled in, before and after.
  was: { title: string; body: string };
  now: { title: string; body: string };
  // The values it names that read differently afterwards.
  values: { id: string; was: string; now: string }[];
  fit: FrameFit;
  // It's approved now, and the change takes the approval back until a person reads it again.
  lapses: boolean;
}

export interface Ripple {
  value: NamedValueId;
  was: string;
  now: string;
  copy: RippleCopy[];
  facts: { claim: string; was: string; now: string }[];
  // The copy's own checks, against the new words: hard checks it fails, and any check it newly fails.
  checks: { asset: string; fails: string[]; newly: string[] }[];
}

// What ripple reads: the product's offer (base lines, each GTM's, the facts and rules), its copy, and the
// open board, so each piece of copy names the card it's drawn on.
export interface RippleInput {
  offer: Pick<Offer, "name" | "primaryPromise" | "offer" | "price" | "pillars" | "audiences" | "gtms" | "claims" | "rules" | "bet">;
  assets: Pick<Asset, "id" | "kind" | "title" | "body" | "gtm" | "approved">[];
  board?: Pick<Architecture, "nodes"> | null;
}

const LINE: Record<"promise" | "price" | "offer", "primaryPromise" | "price" | "offer"> = { promise: "primaryPromise", price: "price", offer: "offer" };
const FIELD: Record<"promise" | "price" | "offer", OfferField> = { promise: "promise", price: "price", offer: "offer" };
const own = (g: GtmOffer, f: OfferField): boolean => g.own.includes(f);

// The offer as it would read after the change. A GTM's own line set to nothing follows the product's
// again, as applyOfferFields writes it; the product's line reaches every GTM that doesn't set its own.
export const applyChange = <O extends RippleInput["offer"]>(o: O, c: NamedValueChange): O => {
  const to = c.to.trim();
  if (c.value.startsWith("fact:")) {
    const id = c.value.slice(5).toLowerCase();
    return { ...o, claims: o.claims.map((x) => (x.id.toLowerCase() === id ? { ...x, text: to } : x)) };
  }
  const k = c.value as "promise" | "price" | "offer";
  const f = FIELD[k];
  const base = o[LINE[k]];
  if (!c.gtm) return { ...o, [LINE[k]]: to, gtms: o.gtms.map((g) => (own(g, f) ? g : { ...g, [k]: to })) };
  return {
    ...o,
    gtms: o.gtms.map((g) => {
      if (g.id !== c.gtm) return g;
      const owns = Boolean(to);
      return { ...g, [k]: owns ? to : base, own: owns ? [...new Set([...g.own, f])] : g.own.filter((x) => x !== f) };
    }),
  };
};

// What a named value reads now, on a GTM: its own line, else the product's; a fact by its id.
export const valueNow = (o: RippleInput["offer"], v: NamedValueId, gtm?: string | null): string => {
  if (v.startsWith("fact:")) return o.claims.find((c) => c.id.toLowerCase() === v.slice(5).toLowerCase())?.text ?? "";
  const k = v as "promise" | "price" | "offer";
  const g = gtm ? o.gtms.find((x) => x.id === gtm) : undefined;
  return g ? g[k] : o[LINE[k]];
};

// Facts by lowercase id, as the file's values give them (src/truth/assets.ts valuesOf).
const source = (o: RippleInput["offer"]) => ({ ...o, claims: o.claims.map((c) => ({ id: c.id.toLowerCase(), text: c.text })) });
const fill = (text: string, values: NamedValue[]): string => (/\{[a-z0-9_.-]+\}/i.test(text) ? renderCitations(text, values) : text);
const frameOf = (a: RippleInput["assets"][number]): FrameId => DEFAULT_FRAME[ASSET_CHANNEL[a.kind]];

// The checks the server runs on copy (app.ts verdictWith), without the buyer's words, which live in the
// store: what a value change alone can break.
const failing = (o: RippleInput["offer"], a: RippleInput["assets"][number], values: NamedValue[]): { hard: string[]; all: string[] } => {
  const on = offerOn(o as Offer, a.gtm);
  const email = a.kind === "email";
  const v = checkCopy(
    { to: "", subject: email ? a.title : "", title: email ? "" : a.title, body: a.body },
    { channel: ASSET_CHANNEL[a.kind], audience: "default", claims: o.claims, values, rules: o.rules, evidence: [], firstTouch: email, known: knownOf(on) },
  );
  const skip = new Set([...(a.title.trim() || a.kind === "page" || a.kind === "hero" ? [] : ["title_len"]), ...(a.kind === "changelog" ? ["depth"] : [])]);
  const bad = v.checks.filter((c) => !c.ok && !skip.has(c.id));
  const said = (c: (typeof bad)[number]) => `${c.label} (${c.value})`;
  return { hard: bad.filter((c) => c.hard).map(said), all: bad.map(said) };
};

export const ripple = (input: RippleInput, change: NamedValueChange): Ripple => {
  const before = input.offer;
  const after = applyChange(before, change);
  const sb = source(before);
  const sa = source(after);
  const copy: RippleCopy[] = [];
  const checks: Ripple["checks"] = [];
  for (const a of input.assets) {
    const vb = namedValues(sb, a.gtm);
    const va = namedValues(sa, a.gtm);
    const raw = `${a.title}\n${a.body}`;
    const ids = new Set([...citedValues(raw, vb), ...citedValues(raw, va)].map((v) => v.id));
    const read = (vs: NamedValue[], id: string) => vs.find((v) => v.id === id)?.text ?? "";
    const values = [...ids].flatMap((id) => (read(vb, id) === read(va, id) ? [] : [{ id, was: read(vb, id), now: read(va, id) }]));
    if (!values.length) continue;
    const was = { title: fill(a.title, vb), body: fill(a.body, vb) };
    const now = { title: fill(a.title, va), body: fill(a.body, va) };
    const lapses = Boolean(a.approved);
    const shownOn = (input.board?.nodes ?? []).filter((n) => n.kind === "copy" && n.copy === a.id);
    const places = shownOn.length ? shownOn.map((n) => ({ card: n.id as string | null, frame: n.frame ?? frameOf(a) })) : [{ card: null, frame: frameOf(a) }];
    for (const p of places) copy.push({ asset: a.id, card: p.card, frame: p.frame, was, now, values, fit: countedFit(p.frame, now), lapses });
    const fb = failing(before, a, vb);
    const fa = failing(after, a, va);
    if (fa.all.length) checks.push({ asset: a.id, fails: fa.hard, newly: fa.all.filter((x) => !fb.all.includes(x)) });
  }
  const facts = change.value.startsWith("fact:") ? [{ claim: change.value.slice(5), was: valueNow(before, change.value), now: change.to.trim() }] : [];
  return { value: change.value, was: valueNow(before, change.value, change.gtm), now: valueNow(after, change.value, change.gtm), copy, facts, checks };
};

// ------------------------------------------------------------------ hard-coded values

// Copy that writes a named value out instead of naming it: "$19 a month" typed into a hero when {price}
// says "$19 a month". It won't follow the price when it changes, so the check offers "Use {price}".
// `partial`: only the price's lead amount ("$19") matched, not its whole words.
export interface HardcodedValue {
  value: NamedValueId;
  token: string;
  words: string;
  at: number;
  partial: boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A money figure at the front of a price: "$19", "€12.50", "19 USD" isn't one.
const LEAD = /^[$€£¥]\s?\d[\d,]*(\.\d+)?/;
// Inside {braces} is a reference, not words.
const inToken = (text: string, at: number): boolean => {
  const open = text.lastIndexOf("{", at);
  return open >= 0 && text.lastIndexOf("}", at) < open && text.indexOf("}", at) > at;
};

export const hardcodedValues = (text: string, offer: Pick<GtmOffer, "promise" | "price" | "offer">, facts: { id: string; text: string }[] = []): HardcodedValue[] => {
  const out: HardcodedValue[] = [];
  const taken: [number, number][] = [];
  const find = (value: NamedValueId, token: string, words: string, partial: boolean, min: number) => {
    const w = words.trim();
    if (w.length < min) return;
    const re = new RegExp(`(?<![\\w$€£¥])${escape(w)}(?![\\w]|\\.\\d)`, "gi");
    for (const m of text.matchAll(re)) {
      const at = m.index ?? 0;
      if (inToken(text, at) || taken.some(([a, b]) => at < b && at + m[0].length > a)) continue;
      taken.push([at, at + m[0].length]);
      out.push({ value, token: `{${token}}`, words: m[0], at, partial });
    }
  };
  // Whole lines first, the longest first, so a price inside a promise is counted once, as the promise.
  const lines = (["promise", "offer", "price"] as const).map((k) => ({ k, w: offer[k] })).sort((a, b) => b.w.length - a.w.length);
  for (const { k, w } of lines) find(k, k, w, false, 3);
  for (const f of facts) find(`fact:${f.id.toLowerCase()}`, f.id.toLowerCase(), f.text, false, 12);
  const lead = LEAD.exec(offer.price.trim())?.[0];
  if (lead && lead !== offer.price.trim()) find("price", "price", lead, true, 2);
  return out.sort((a, b) => a.at - b.at);
};

// ------------------------------------------------------------------ proposals

// The named values a proposal changes: an offer change's lines (its promise is `message`), a claim
// change's new words for a fact. What the Inbox and the MCP show the ripple of, before anyone accepts.
export const proposalChanges = (kind: string, payload: Record<string, unknown>): NamedValueChange[] => {
  const str = (k: string): string | null => (typeof payload[k] === "string" ? (payload[k] as string) : null);
  if (kind === "offer") {
    const gtm = str("gtm");
    return ([["message", "promise"], ["price", "price"], ["offer", "offer"]] as const).flatMap(([k, value]) => {
      const to = str(k);
      return to?.trim() ? [{ value, to, gtm }] : [];
    });
  }
  if ((kind === "fact" || kind === "claim") && str("claim") && str("text")?.trim() && !payload.drop) return [{ value: `fact:${(str("claim") ?? "").toLowerCase()}`, to: str("text") ?? "" }];
  return [];
};

// Each change's ripple, read against the offer as the ones before it leave it: one proposal can change a
// promise and a price at once.
export const ripples = (input: RippleInput, changes: NamedValueChange[]): Ripple[] => {
  const out: Ripple[] = [];
  let offer = input.offer;
  for (const c of changes) {
    out.push(ripple({ ...input, offer }, c));
    offer = applyChange(offer, c);
  }
  return out;
};
