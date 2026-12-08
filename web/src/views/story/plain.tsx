// The board in plain words: each card's name, what to ask Claude about it, and its next step.
// Pure functions over the workspace, the offer and the bet; no React state.

import { excerpt, unquote, writtenOnly } from "@core/claimtext.ts";
import type { BoardCard } from "@core/cards.ts";
import type { ArchNode, Bet, Claim, NodeKind, Reading, Workspace } from "@core/types.ts";
import { OUTCOME_KINDS, type Totals } from "@core/outcomes.ts";

// What placing a card of each kind makes, in the place tool and the empty board.
export const NEW_LABEL: Record<NodeKind, string> = {
  note: "Comment",
  named: "New value",
  copy: "New copy",
  fact: "New fact",
  number: "New number",
};

// A card's name as the board shows it: a comment's own words, else what it points at says.
export const cardName = (n: Pick<ArchNode, "id" | "kind" | "label">, cards: readonly BoardCard[]): string => {
  if (n.kind === "note") return n.label;
  const c = cards.find((x) => x.id === n.id);
  if (!c) return n.label || n.id;
  switch (c.kind) {
    case "named":
      return c.label;
    case "copy":
      return c.title || c.shown.title || c.shown.body.split("\n")[0] || "Copy";
    case "fact":
      return c.text;
    case "number":
      return c.label;
    case "missing":
      return c.says;
    case "note":
      return c.text;
  }
};

export const lowerFirst = (s: string): string => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const upperFirst = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const dateOf = (iso: string, year = false): string =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });

// A reading that counts your own work (deploys, commits) says you're shipping, not that anyone came.
export const isActivity = (r: Reading): boolean => /deploy|commit|build|release|push|merge/i.test(r.label);

// ------------------------------------------------------------------ facts as proof

// The facts each card rests on: a fact card its own fact, a value that shows a fact that fact.
export function placeClaims(claims: Claim[], nodes: ArchNode[]): { byNode: Map<string, Claim[]>; loose: Claim[] } {
  const byNode = new Map<string, Claim[]>();
  const used = new Set<string>();
  for (const n of nodes) {
    const id = n.kind === "fact" ? n.claim : n.kind === "named" && n.value?.startsWith("fact:") ? n.value.slice(5) : undefined;
    const c = id ? claims.find((x) => x.id === id) : undefined;
    if (!c) continue;
    byNode.set(n.id, [c]);
    used.add(c.id);
  }
  return { byNode, loose: claims.filter((c) => !used.has(c.id)) };
}

export const sourceOf = (c: Claim): string => {
  if (!c.anchor) return "your notes";
  if (c.anchor.kind === "url") {
    try {
      return new URL(c.anchor.url).hostname;
    } catch {
      return c.anchor.url;
    }
  }
  if (c.anchor.kind === "stripe") return "Stripe";
  if (c.anchor.kind === "route") return c.anchor.route;
  if (c.anchor.kind === "event") return `the ${c.anchor.event} event`;
  return c.anchor.path.split("/").pop() ?? c.anchor.path;
};

export { excerpt, writtenOnly };
export const proofWord = (c: Claim): string => (writtenOnly(c) ? "Only written in" : "Proven by");



// ------------------------------------------------------------------ results by ref

// What came back by ref on the links in a card's copy, added up across its pieces; null when nothing did.
export function cardResults(n: Pick<ArchNode, "id">, ws: Pick<Workspace, "assets" | "results">): Totals | null {
  const all = ws.assets.flatMap((a) => {
    const r = a.card === n.id ? ws.results[a.id] : undefined;
    return r?.totals.outcomes ? [r.totals] : [];
  });
  if (!all.length) return null;
  const t: Totals = { n: Object.fromEntries(OUTCOME_KINDS.map((k) => [k, 0])) as Totals["n"], money: {}, first: null, last: null, outcomes: 0 };
  for (const x of all) {
    for (const k of OUTCOME_KINDS) t.n[k] += x.n[k] ?? 0;
    for (const [cur, v] of Object.entries(x.money)) t.money[cur] = (t.money[cur] ?? 0) + v;
    if (x.first && (!t.first || x.first < t.first)) t.first = x.first;
    if (x.last && (!t.last || x.last > t.last)) t.last = x.last;
    t.outcomes += x.outcomes;
  }
  return t;
}

// ------------------------------------------------------------------ asks, by what the card needs now

export type Ask = { label: string; ask: string };
export type NextStep = { text: string; primary: Ask; more: Ask[] };

// Words Claude writes for me become a draft I approve, never text stuffed into a card.
const NOSEND = "Put the words in a draft I can read and approve: first add_signal (kind product, source_name \"claude\", a title saying what it's for), then suggest_asset with kind post, page or email, replies set to that find's id when it answers someone. Don't put the copy in the card's description, and don't send anything.";

// ------------------------------------------------------------------ four capabilities, on every card

// What an agent can do with any card: see what's real (Observe), find other ways to win (Explore),
// make a change (Execute) and put a number on it (Measure). Observe reads the card's own kind of
// reality; the other three are the same everywhere. Claude proposes; the person decides.
export type Capability = "observe" | "explore" | "execute" | "measure";
export const CAPABILITIES: { id: Capability; label: string }[] = [
  { id: "observe", label: "Observe" },
  { id: "explore", label: "Explore" },
  { id: "execute", label: "Execute" },
  { id: "measure", label: "Measure" },
];

export function powersFor(n: Pick<ArchNode, "id" | "kind" | "label">): Record<Capability, Ask> {
  const l = unquote(n.label);
  const observe = ((): string => {
    switch (n.kind) {
      case "named":
        return `Check what "${l}" says against the code, our facts and what buyers say. Is it true today, and do they say it that way? Two short lines, with links.`;
      case "fact":
        return `Check the fact "${l}" against the code. Is it still true? Say what proves it, file and line.`;
      case "copy":
        return `Read the copy "${l}" as a first-time reader would, in the place it appears: what it says, what it promises, what's missing. Three short lines.`;
      case "number":
        return `Read what "${l}" counts and where the number comes from. Is it moving, and what moved it? Two short lines.`;
      default:
        return `Look at what's real about "${l}" today, from the code, the live pages and the connected tools. Three short lines.`;
    }
  })();
  return {
    observe: { label: "Observe", ask: observe },
    explore: { label: "Explore", ask: `List three different ways to win with "${l}" that we aren't trying, one line each, ranked by how much each would move the bet. Leave the best one as a comment on "${n.id}".` },
    execute: { label: "Execute", ask: `Make the one most useful change for "${l}" now: a change to the board, a draft (${NOSEND}), or a change to the product's code with propose_code_change, whichever fits. Say in one line what you did. Never send or publish anything.` },
    measure: { label: "Measure", ask: `Put a number on "${l}": find what measures it in the connected tools or the code and record it on this card. Visits, sign-ups, replies or revenue, never deploys. If nothing measures it, say exactly what would.` },
  };
}

// Claude's advised next step for this card wins over Tract's own guess; its buttons stay.
export function nextFor(n: ArchNode, ws: Workspace, bet: Bet | null, proofs: Claim[]): NextStep {
  const guess = guessNext(n, ws, bet, proofs);
  const advised = ws.briefs[n.id]?.next;
  if (!advised) return guess;
  // What Claude advised is what the button does; the usual question moves beside it.
  const l = unquote(n.label);
  return {
    text: `Claude advises: ${advised}`,
    primary: { label: "Do this", ask: `On "${l}", you advised: ${advised} Do it now: read the code and the board first, make the change as a proposal I can keep or undo, and say in one line what you did. Don't send anything.` },
    more: [guess.primary, ...guess.more].slice(0, 2),
  };
}

function guessNext(n: ArchNode, _ws: Workspace, bet: Bet | null, proofs: Claim[]): NextStep {
  const l = unquote(n.label);
  const by = bet?.test?.by ? dateOf(bet.test.by) : null;
  switch (n.kind) {
    case "fact":
      return proofs.some((c) => c.status !== "verified")
        ? { text: `“${l}” changed since you checked.`, primary: { label: "Is it still true?", ask: `Check the fact "${l}" against the code. Is it still true? Say what proves it, file and line, and propose new words if it changed.` }, more: [] }
        : { text: `Say “${l}” where buyers will read it.`, primary: { label: "Where should we say it?", ask: `Where should "${l}" be said that it isn't yet? Name the copy, and draft the line. ${NOSEND}` }, more: [] };
    case "copy":
      return { text: `Make “${l}” do more for the bet.`, primary: { label: "Sharpen it", ask: `Sharpen the copy "${l}" so it moves the bet${by ? ` before ${by}` : ""}: name its values and facts as {tokens} where they fit. ${NOSEND}` }, more: [] };
    case "number":
      return { text: `Find out what moves “${l}”.`, primary: { label: "What moves it?", ask: `What moves "${l}"? Use the connected tools and the code, and say in two lines what would raise it.` }, more: [] };
    case "named":
      return { text: `Check “${l}” still holds.`, primary: { label: "Does it still hold?", ask: `Does "${l}" still hold, against the code, our facts and what buyers say? Say yes or no in one line, then why.` }, more: [] };
    default:
      return { text: "", primary: { label: "What should I do here?", ask: `What should I do next about "${l}"?` }, more: [] };
  }
}

// What Claude is told to announce what shipped: in the shared kernel, so a test holds it under the cap.
export { shipAsk } from "@core/asks.ts";

// What Claude is told when an empty board asks it to draft one.
export const DRAFT_BOARD =
  "Draft our go-to-market board: read the code, the offer and the connected tools, then propose the values copy uses (the promise, the price, the offer, who it's for), the facts that prove them, the copy in the places buyers read it, and the numbers that count it. Keep it small and plain.";
