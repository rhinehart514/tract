// How one section of the board is doing, read from what Tract already holds: the numbers connected
// tools reported on its cards, the results that came back by ref on its copy, and its cards' lists.
// What nothing measures is said too (blind spots), so a section never looks fine just because it's
// quiet. Pure: the workspace in, a few numbers and words out.

import { countShort } from "./lists.ts";
import { leadOf } from "./noise.ts";
import { kindWords, OUTCOME_KINDS, type OutcomeKind } from "./outcomes.ts";
import type { ArchNode, Workspace } from "./types.ts";

// One number for the whole section: a label's latest values added up across its cards.
export interface SectionNumber {
  label: string;
  value: number;
  before: number | null;
  // The sum of each card's history, aligned from the latest backwards.
  history: number[];
  cards: number;
}

export interface SectionStats {
  cards: number;
  // Cards with a number, results by ref or a list: something real says how they're doing.
  measured: number;
  blind: ArchNode[];
  live: number;
  // What its lists hold, and what came this week.
  found: number;
  foundWeek: number;
  // Cards Claude fills on a schedule.
  running: number;
  numbers: SectionNumber[];
  // Results that came back by ref on the copy tied to its cards.
  results: Partial<Record<OutcomeKind, number>>;
}

const BUILT = new Set(["surface", "conversion", "loop"]);

export function sectionStats(ws: Pick<Workspace, "readings" | "lists" | "results" | "assets">, nodes: ArchNode[]): SectionStats {
  const ids = new Set(nodes.map((n) => n.id));
  const byLabel = new Map<string, SectionNumber>();
  for (const n of nodes) {
    for (const r of ws.readings[n.id] ?? []) {
      const key = r.label.toLowerCase();
      const s = byLabel.get(key) ?? { label: r.label, value: 0, before: 0, history: [], cards: 0 };
      s.value += r.value;
      s.before = s.before === null || r.before === null ? null : s.before + r.before;
      // Align from the latest value backwards, so cards with shorter histories still add up.
      const h = [...s.history];
      const len = Math.max(h.length, r.history.length);
      const out: number[] = [];
      for (let i = 1; i <= len; i++) out.unshift((h[h.length - i] ?? 0) + (r.history[r.history.length - i] ?? 0));
      s.history = out;
      s.cards += 1;
      byLabel.set(key, s);
    }
  }
  const results: Partial<Record<OutcomeKind, number>> = {};
  const withResults = new Set<string>();
  for (const a of ws.assets) {
    if (!a.card || !ids.has(a.card)) continue;
    const t = ws.results[a.id]?.totals;
    if (!t?.outcomes) continue;
    withResults.add(a.card);
    for (const k of OUTCOME_KINDS) if (t.n[k]) results[k] = (results[k] ?? 0) + t.n[k];
  }
  const measuredOf = (n: ArchNode) => Boolean(leadOf(ws.readings[n.id])) || withResults.has(n.id) || (ws.lists[n.id]?.total ?? 0) > 0;
  // Notes are thoughts, not steps: they're never blind.
  const steps = nodes.filter((n) => n.kind !== "note");
  const blind = steps.filter((n) => !measuredOf(n));
  const lists = steps.map((n) => ws.lists[n.id]).filter((l) => l !== undefined);
  return {
    cards: steps.length,
    measured: steps.length - blind.length,
    blind,
    live: steps.filter((n) => BUILT.has(n.kind) && n.status === "live").length,
    found: lists.reduce((s, l) => s + l.total, 0),
    foundWeek: lists.reduce((s, l) => s + l.week, 0),
    running: lists.filter((l) => l.job?.on).length,
    numbers: [...byLabel.values()].sort((a, b) => b.cards - a.cards || b.value - a.value),
    results,
  };
}

// The section in a few words for its heading: its lead number, else what came back, else what it
// found, else how much of it nothing measures.
export function statsWords(s: SectionStats): string {
  const lead = s.numbers[0];
  if (lead) return `${countShort(Math.round(lead.value))} ${lead.label.toLowerCase()}`;
  const back = OUTCOME_KINDS.filter((k) => s.results[k]).map((k) => kindWords(k, s.results[k] ?? 0));
  if (back.length) return back.slice(0, 2).join(" · ");
  if (s.found) return `${countShort(s.found)} found${s.foundWeek ? ` · +${countShort(s.foundWeek)} this week` : ""}`;
  if (!s.cards) return "Empty";
  return s.measured ? `${s.measured} of ${s.cards} measured` : "Nothing measured yet";
}
