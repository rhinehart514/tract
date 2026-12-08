// The canvas of real things (docs/architecture.md, step 9): a product's own pages, its audiences in
// their words, its rivals' pages and the copy waiting on the person, with proof under every sentence
// that makes a claim. Pure, so the server, the app and the tests read pages the same way.
//
// Proof attaches to a page's text from its latest snapshot (evidence), never to a picture: the
// picture is for looking at.

import { claimsUsed, writtenOnly } from "./claimtext.ts";
import { diffLines } from "./diff.ts";
import type { Claim } from "./types.ts";

export interface ThingShot {
  id: number;
  at: string;
  width: number;
  height: number;
}

export interface ThingSnapshot {
  // When Tract read the page, and when it last answered.
  at: string;
  title: string;
  // How many versions Tract has kept.
  versions: number;
}

// A sentence on a page that states one or more of the product's facts.
export interface PageSentence {
  text: string;
  claims: string[];
}

export interface ThingPage {
  // The board card it is: its id is what selection, ask and history name.
  card: string;
  url: string;
  label: string;
  audience: string | null;
  snapshot: ThingSnapshot | null;
  shot: ThingShot | null;
  // Why there's no picture (no browser here, the last try failed), in words. Null when there is one.
  shotNote: string | null;
  // The last read failed: why, and when it was tried.
  error: string | null;
  checkedAt: string | null;
  sentences: PageSentence[];
}

export interface ThingRival {
  // The card or subject it is.
  id: string;
  card: string | null;
  name: string;
  url: string | null;
  snapshot: ThingSnapshot | null;
  shot: ThingShot | null;
  shotNote: string | null;
  error: string | null;
  // What changed between its last two snapshots. Null with one snapshot or none.
  changed: { since: string; added: string[]; removed: string[] } | null;
}

export interface Things {
  pages: ThingPage[];
  rivals: ThingRival[];
  // Places on the board with no address, so nothing real to show: named so they aren't lost.
  unaddressed: { id: string; label: string }[];
  // Claude's new words for a fact, waiting on you: shown as a tracked change on the sentence.
  edits: { proposal: number; claim: string; text: string; why: string }[];
  // Where you put each thing on this canvas, by its id. Things you never moved lay themselves out.
  layout: Record<string, [number, number]>;
}

// A page's words as sentences a reader meets: one per line of the snapshot, split at full stops,
// long enough to say something and short enough to be one claim.
export const sentencesOf = (text: string): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of text.split("\n")) {
    for (const raw of line.split(/(?<=[.!?])\s+(?=[A-Z0-9$“"])/)) {
      const s = raw.replace(/\s+/g, " ").trim();
      const key = s.toLowerCase();
      if (s.length < 16 || s.length > 320 || seen.has(key) || s.split(" ").length < 3) continue;
      seen.add(key);
      out.push(s);
    }
  }
  return out;
};

// The sentences on a page that state a fact, in the order the page says them. A fact the page
// states twice shows under its first sentence only; at most `max` sentences.
export const claimSentences = (text: string, claims: Claim[], max = 12): PageSentence[] => {
  const facts = claims.filter((c) => (c.kind ?? "fact") === "fact");
  if (!facts.length) return [];
  const shown = new Set<string>();
  const out: PageSentence[] = [];
  for (const s of sentencesOf(text)) {
    const ids = claimsUsed(s, facts)
      .map((u) => u.claimId)
      .filter((id) => !shown.has(id));
    if (!ids.length) continue;
    for (const id of ids) shown.add(id);
    out.push({ text: s, claims: ids });
    if (out.length >= max) break;
  }
  return out;
};

// What proves a fact, as the canvas says it under a sentence.
// code: the code backs it. docs: only your docs say it, so only you can vouch for it. page: a live page
// backs it. stale: its proof changed. removed: its proof is gone. unchecked: Tract couldn't check it
// just now. none: nothing points at proof.
export type ProofState = "code" | "docs" | "page" | "stale" | "removed" | "unchecked" | "none";

export interface Proof {
  state: ProofState;
  // Where: a path with its line, or the page's address.
  where: string | null;
  // Confirmed by a person (docs, page) or found in the code: true once it's verified.
  confirmed: boolean;
  // When a person (or the code check) last said yes, as YYYY-MM-DD.
  on: string | null;
  // Words for the line under the sentence.
  says: string;
}

const short = (iso: string): string => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export const proofOf = (c: Claim): Proof => {
  const a = c.anchor;
  const where = !a ? null : a.kind === "url" ? a.url : a.kind === "lines" ? `${a.path}:${a.from}` : a.kind === "route" ? a.route : a.kind === "stripe" ? `Stripe ${a.price}` : a.path;
  const on = c.confirmedOn ? c.confirmedOn.slice(0, 10) : null;
  const confirmed = c.status === "verified";
  if (!a) return { state: "none", where, confirmed: false, on, says: "Nothing proves it yet" };
  if (c.status === "removed") return { state: "removed", where, confirmed: false, on, says: "Its proof is gone" };
  if (c.status === "stale") return { state: "stale", where, confirmed: false, on, says: `Its proof changed${on ? ` since you confirmed it ${short(on)}` : ""}` };
  if (c.unchecked) return { state: "unchecked", where, confirmed, on, says: `Couldn't check just now${on && confirmed ? ` · confirmed ${short(on)}` : ""}` };
  if (writtenOnly(c)) return { state: "docs", where, confirmed, on, says: confirmed && on ? `You said it's true ${short(on)} · only your docs say it` : "Only your docs say it. Is it true?" };
  if (a.kind === "url") return { state: "page", where, confirmed, on, says: confirmed && on ? `Confirmed ${short(on)}` : "Not confirmed yet" };
  return { state: "code", where, confirmed, on, says: confirmed && on ? `Confirmed ${short(on)}` : confirmed ? "Confirmed" : "Not confirmed yet" };
};

// Lines a rival's page gained and lost between two snapshots, the most telling first (longest), a few each.
export const pageChanges = (before: string, after: string, max = 3): { added: string[]; removed: string[] } => {
  const d = diffLines(before, after);
  const pick = (op: "add" | "del") =>
    d.lines
      .filter((l) => l.op === op && l.text.trim().length >= 12)
      .map((l) => l.text.trim())
      .sort((x, y) => y.length - x.length)
      .slice(0, max);
  return { added: pick("add"), removed: pick("del") };
};
