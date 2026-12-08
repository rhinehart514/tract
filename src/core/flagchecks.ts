// The opt-in reality check (docs/explorations/visual-canvas.md, section 3): the deterministic checks a
// person or an agent runs over part of the board, each finding pinned to the one card it's about. Pure:
// the server pins what this returns, and nothing here reads a file or the store.
//
// A flag says one short plain sentence and cites what it rests on (card, fact, copy ids); never nothing.

import { type BoardCard, type CopyCard, type Flag, type FlagCheck, FLAG_CHECKS } from "./cards.ts";
import { CHANNEL_DEFS } from "./channels.ts";
import { claimsUsed, mayContradict, untracedFigures } from "./claimtext.ts";
import { knownOf } from "./checks.ts";
import { namedValues, type GtmOffer } from "./offers.ts";
import { audienceOf, ruleChecks } from "./rulecheck.ts";
import { ASSET_CHANNEL, type Architecture, type Asset, type Claim, type Offer } from "./types.ts";

// A flag before it's pinned: the store gives it an id, who filed it, the run and when.
export type NewFlag = Pick<Flag, "card" | "level" | "check" | "says" | "cites">;

// What a check runs over: some cards, a frame (by id or name), what the person is looking at, or all of it.
export type FlagScope = { cards: string[] } | { frame: string } | { view: true } | { board: true };

export interface FlagInput {
  board: Architecture;
  // The board resolved (core/cards.ts): what each card shows now.
  cards: BoardCard[];
  assets: Asset[];
  // Every claim: facts and the held ones.
  claims: Claim[];
  // The product's offer: its rules, its name, every GTM's lines.
  offer: Offer;
  // The open GTM's offer.
  gtm: GtmOffer;
  // What else backs a figure besides the facts and the offer: readings, results, what buyers said.
  trail?: string[];
  // The cards in the person's view, when the app has said; without it a view check covers the board.
  inView?: string[];
  // Findings from checks that read outside the board (a Stripe price against the words), already
  // worked out by the caller. Passed through for the cards in scope.
  priceChecks?: NewFlag[];
}

const quoted = (s: string, max = 60): string => {
  const t = s.trim().replace(/\s+/g, " ");
  return `“${t.length > max ? `${t.slice(0, max - 1)}…` : t}”`;
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// The frame a card's corner sits in, smallest first, by id or by name.
const inFrame = (board: Architecture, frame: string): Set<string> => {
  const f = (board.frames ?? []).find((x) => x.id === frame) ?? (board.frames ?? []).find((x) => x.label.toLowerCase() === frame.trim().toLowerCase());
  if (!f) return new Set();
  return new Set(
    board.nodes
      .filter((n) => {
        const [x, y] = n.at ?? [Number.NaN, Number.NaN];
        return x >= f.at[0] && y >= f.at[1] && x <= f.at[0] + f.size[0] && y <= f.at[1] + f.size[1];
      })
      .map((n) => n.id),
  );
};

// The cards a scope covers, in board order. A frame that isn't on the board covers nothing.
export const scopeCards = (i: Pick<FlagInput, "board" | "inView">, scope: FlagScope): string[] => {
  const all = i.board.nodes.map((n) => n.id);
  if ("cards" in scope) {
    const want = new Set(scope.cards);
    return all.filter((id) => want.has(id));
  }
  if ("frame" in scope) {
    const inside = inFrame(i.board, scope.frame);
    return all.filter((id) => inside.has(id));
  }
  if ("view" in scope && i.inView) {
    const seen = new Set(i.inView);
    return all.filter((id) => seen.has(id));
  }
  return all;
};

// Words that name a value as it's written: "$19" when the price is "$19 a month", the promise said
// out in full, the offer line. Copy that types them won't change when the value does; {price} would.
// Read on the words as written, so a {price} that fills in to "$19" isn't a literal.
const MONEY = /\$\s?\d+(?:,\d{3})*(?:\.\d+)?/g;
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9$%.]+/g, " ").replace(/\.(?=\s|$)/g, "").trim();
export const literalValues = (text: string, offer: { price: string; promise: string; offer: string }): { value: "price" | "promise" | "offer"; literal: string }[] => {
  const raw = text.replace(/\{[a-z0-9_.-]+\}/gi, " ");
  const out: { value: "price" | "promise" | "offer"; literal: string }[] = [];
  for (const m of new Set(offer.price.match(MONEY) ?? [])) {
    const bare = m.replace(/\s/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`${bare}(?![\\d,.]*\\d)`).test(raw.replace(/\$\s+/g, "$"))) out.push({ value: "price", literal: m.replace(/\s/g, "") });
  }
  const body = ` ${flat(raw)} `;
  for (const k of ["promise", "offer"] as const) {
    const line = flat(offer[k]);
    // A short line ("Free") is a word anyone may use; only a sentence counts.
    if (line.split(" ").length >= 4 && body.includes(` ${line} `)) out.push({ value: k, literal: offer[k].trim() });
  }
  return out;
};

const NAMED_GTM_VALUE = /\{(price|promise|offer)\.([a-z0-9-]+)\}/gi;
const LINE_WORD = { price: "price", promise: "promise", offer: "offer line" } as const;

export const boardChecks = (i: FlagInput, scope: FlagScope, only: readonly FlagCheck[] = FLAG_CHECKS): NewFlag[] => {
  const want = new Set(only);
  const inScope = new Set(scopeCards(i, scope));
  const out: NewFlag[] = [];
  const add = (f: NewFlag) => {
    if (want.has(f.check) && inScope.has(f.card) && f.cites.length) out.push(f);
  };
  const claim = (id: string) => i.claims.find((c) => c.id === id);
  const assetOf = (c: CopyCard) => i.assets.find((a) => a.id === c.asset);
  const copyCards = i.cards.filter((c): c is CopyCard => c.kind === "copy");
  const nameOf = (c: CopyCard) => (c.title.trim() ? quoted(c.title, 40) : `the ${c.frame.replace(/-/g, " ")} copy`);
  const known = knownOf({ ...i.offer, price: i.gtm.price, primaryPromise: i.gtm.promise, offer: i.gtm.offer });

  // ---------------------------------------------------------------- proof
  for (const c of i.cards) {
    if (c.kind === "fact" && c.status !== "verified")
      add({ card: c.id, level: c.status === "unverified" ? "warn" : "fail", check: "proof", says: c.status === "unverified" ? "Nobody has confirmed this fact yet." : c.status === "stale" ? "Its proof changed in the code; check it still holds." : "Its proof is gone from the code.", cites: [c.id, c.claim] });
    if (c.kind === "named" && c.value.startsWith("fact:") && c.proof && c.proof !== "verified") {
      const id = c.value.slice(5);
      add({ card: c.id, level: c.proof === "unverified" ? "warn" : "fail", check: "proof", says: c.proof === "unverified" ? `{${id}} names a fact nobody has confirmed yet.` : `{${id}} names a fact whose proof ${c.proof === "stale" ? "changed in" : "is gone from"} the code.`, cites: [c.id, id] });
    }
  }

  for (const c of copyCards) {
    const a = assetOf(c);
    if (!a) continue;
    const raw = `${a.title}\n${a.body}`;
    const shown = `${c.shown.title}\n${c.shown.body}`;
    const channel = ASSET_CHANNEL[a.kind];

    // -------------------------------------------------------------- drift
    for (const u of claimsUsed(raw, i.claims)) {
      if (u.status !== "stale" && u.status !== "removed") continue;
      add({ card: c.id, level: "fail", check: "drift", says: `Uses ${quoted(claim(u.claimId)?.text ?? u.claimId)}, whose proof ${u.status === "stale" ? "changed in" : "is gone from"} the code.`, cites: [c.id, u.claimId, a.id] });
    }

    // -------------------------------------------------------------- limit
    for (const cut of c.fit.cut.filter((x) => x.over))
      add({ card: c.id, level: "fail", check: "limit", says: `${cut.n} ${cut.unit} where this frame fits ${cut.max}: ${plural(cut.n - cut.max, cut.unit === "chars" ? "char" : cut.unit.slice(0, -1))} over.`, cites: [c.id, a.id] });

    // -------------------------------------------------------------- coherence
    for (const x of mayContradict(shown, i.claims, [i.offer.name]))
      add({ card: c.id, level: "warn", check: "coherence", says: `${quoted(x.sentence)} may say the opposite of the fact ${quoted(x.claim.text)}.`, cites: [c.id, x.claim.id, a.id] });
    for (const m of raw.matchAll(NAMED_GTM_VALUE)) {
      const [token, line = "price", gtm = ""] = m;
      const mine = a.gtm ?? i.gtm.id;
      if (gtm === mine || !i.offer.gtms.some((g) => g.id === gtm)) continue;
      const name = i.offer.gtms.find((g) => g.id === gtm)?.name ?? gtm;
      add({ card: c.id, level: "warn", check: "coherence", says: `Names ${token}, the ${LINE_WORD[line.toLowerCase() as keyof typeof LINE_WORD]} of the ${name} GTM, not this one's.`, cites: [c.id, a.id] });
    }
    for (const l of a.lapsed)
      add({ card: c.id, level: "warn", check: "coherence", says: `Approved when {${l.id}} read ${quoted(l.was, 40)}; it reads ${quoted(l.now, 40)} now.`, cites: [c.id, a.id] });

    // -------------------------------------------------------------- hygiene
    const failed = CHANNEL_DEFS[channel].craft({ to: a.to ?? "", subject: a.kind === "email" ? c.shown.title : "", title: a.kind === "email" ? "" : c.shown.title, body: c.shown.body }, a.kind === "email").filter((x) => !x.ok);
    if (failed.length) add({ card: c.id, level: "info", check: "hygiene", says: failed.map((x) => x.hint).join(" "), cites: [c.id, a.id] });
    const audience = audienceOf(i.board, a.card);
    for (const r of ruleChecks(i.offer.rules, channel, audience, shown).filter((x) => !x.ok)) add({ card: c.id, level: "warn", check: "hygiene", says: `${r.label}: ${r.value}. ${r.hint}`, cites: [c.id, a.id, r.id] });
    for (const l of literalValues(raw, { price: i.gtm.price, promise: i.gtm.promise, offer: i.gtm.offer }))
      add({ card: c.id, level: "warn", check: "hygiene", says: `Types ${quoted(l.literal, 40)} where {${l.value}} would change with it. Use {${l.value}}.`, cites: [c.id, a.id] });

    // -------------------------------------------------------------- trail
    const loose = untracedFigures(shown, [...i.claims.map((x) => x.text), ...known, ...(i.trail ?? [])]);
    if (loose.length) add({ card: c.id, level: "warn", check: "trail", says: `${loose.slice(0, 3).join(", ")}: no fact, number or quote backs ${loose.length === 1 ? "it" : "them"}.`, cites: [c.id, a.id] });
  }

  // Two copy cards that read the same value differently: a GTM's own price beside the product's, or a
  // piece of copy for another GTM. The card that isn't reading the open GTM's value is the one flagged.
  const here = new Map(namedValues({ ...i.offer, claims: i.claims }, i.gtm.id).map((v) => [v.id, v.text]));
  const readings = new Map<string, Map<string, CopyCard[]>>();
  for (const c of copyCards)
    for (const v of assetOf(c)?.values ?? []) {
      if (!here.has(v.id)) continue;
      const by = readings.get(v.id) ?? new Map<string, CopyCard[]>();
      by.set(v.text, [...(by.get(v.text) ?? []), c]);
      readings.set(v.id, by);
    }
  for (const [id, by] of readings) {
    if (by.size < 2) continue;
    const ref = here.get(id) ?? "";
    const right = by.get(ref)?.[0] ?? [...by.entries()].sort((a, b) => b[1].length - a[1].length)[0]?.[1][0];
    for (const [text, cards] of by) {
      if (text === ref || !right) continue;
      for (const c of cards) {
        if (c.id === right.id) continue;
        add({ card: c.id, level: "warn", check: "coherence", says: `Reads {${id}} as ${quoted(text, 40)}; ${nameOf(right)} reads it as ${quoted(by.has(ref) ? ref : (assetOf(right)?.values.find((v) => v.id === id)?.text ?? ref), 40)}.`, cites: [c.id, right.id, c.asset] });
      }
    }
  }

  // Numbers on the board's own cards (a market's size, a goal) with nothing behind them.
  for (const c of i.cards) {
    if (!("node" in c)) continue;
    const loose = untracedFigures(c.node.label, [...i.claims.map((x) => x.text), ...known, ...(i.trail ?? [])]);
    if (loose.length) add({ card: c.id, level: "info", check: "trail", says: `${loose.slice(0, 3).join(", ")}: no fact, number or quote backs ${loose.length === 1 ? "it" : "them"}.`, cites: [c.id] });
  }

  // ---------------------------------------------------------------- price
  for (const f of i.priceChecks ?? []) add({ ...f, check: "price" });

  return out;
};

// One flag's identity across passes: the same card, check and words is the same finding.
export const flagKey = (f: Pick<Flag, "card" | "check" | "says">): string => `${f.card}\u0000${f.check}\u0000${f.says}`;
