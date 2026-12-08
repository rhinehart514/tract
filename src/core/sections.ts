// How one section of the board is doing, read from what Tract already holds: the numbers connected
// tools reported on its cards, the results that came back by ref on its copy, and its cards' lists.
// What nothing measures is said too (blind spots), so a section never looks fine just because it's
// quiet. Pure: the workspace in, a few numbers and words out.

import { countShort } from "./lists.ts";
import { leadOf } from "./noise.ts";
import { kindWords, OUTCOME_KINDS, type OutcomeKind } from "./outcomes.ts";
import { frameOf } from "./shapes.ts";
import type { Area, ArchNode, BoardFrame, NodeKind, Workspace } from "./types.ts";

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

// Whether a section has anything to say about how it's doing: a number, a result, a find or a
// measured card. Without one the board shows its name and question only.
export const hasNews = (s: SectionStats): boolean => Boolean(s.numbers[0] || OUTCOME_KINDS.some((k) => s.results[k]) || s.found || s.measured);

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

// ---------------------------------------------------------------- which section a card sits in
// One answer for the wide board, the phone's lanes, Layers and a section's sheet. The sections
// themselves (their titles, colours and kinds) are the app's; they come in as `cols`.

export interface SectionCol {
  title: string;
  area?: Area;
  groups: { kind: NodeKind }[];
}

// A group inside a section that isn't one of its stored kinds: the channels or the bet at its head,
// and cards that sit in the section's region though their kind belongs elsewhere.
export const HEAD_GROUP = -1;
export const ALSO_HERE = 99;

// Which section a frame is: one Tidy made (lane-N), one given a section's colour, or one named for it.
// A frame is a region; the cards inside it are that section's, whatever their kind.
export const sectionOfFrame = (cols: SectionCol[], f: BoardFrame): number | null => {
  const byArea = f.area ? cols.findIndex((c) => c.area === f.area) : -1;
  if (byArea >= 0) return byArea;
  // Only a lane that is one of the sections: an older board's "lane-5" was its Notes, not a section.
  const lane = f.id.startsWith("lane-") ? Number(f.id.slice(5)) : -1;
  if (Number.isInteger(lane) && lane >= 0 && lane < cols.length) return lane;
  const byName = cols.findIndex((c) => c.title.toLowerCase() === f.label.trim().toLowerCase());
  return byName >= 0 ? byName : null;
};

export const hostOf = (url: string | undefined): string | null => (url ? (/^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? null) : null);

// The product's own site: the host most of its pages share.
export const ownHostOf = (nodes: ArchNode[]): string | null => {
  const count = new Map<string, number>();
  for (const n of nodes) {
    const h = n.kind === "surface" ? hostOf(n.url) : null;
    if (h) count.set(h, (count.get(h) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

// What a card is for placing it: a page on the product's own site is a page (Presence); a place
// elsewhere (a newsletter, a group, another site) is a channel (Distribution).
export const sectionKind = (n: ArchNode, ownHost: string | null): NodeKind => (n.kind === "surface" && (!n.url || hostOf(n.url) !== ownHost) ? ("channel" as NodeKind) : n.kind);

// Which section and group a kind belongs in, by kind alone. Widgets head Growth; channels head Distribution.
export const laneOfKind = (cols: SectionCol[], k: NodeKind): [number, number] => {
  if (k === ("widget" as NodeKind)) return [cols.findIndex((c) => c.title === "Growth"), HEAD_GROUP];
  if (k === ("channel" as NodeKind)) return [cols.findIndex((c) => c.title === "Distribution"), HEAD_GROUP];
  const col = cols.findIndex((c) => c.groups.some((g) => g.kind === k));
  return col < 0 ? [cols.length, 0] : [col, cols[col]?.groups.findIndex((g) => g.kind === k) ?? 0];
};

// A card's section and group: the section region it sits in, else where its kind belongs. A card
// in another section's region is grouped under "Also here".
export const slotOf = (own: [number, number], held: number | null): [number, number] => (held === null || held === own[0] ? own : [held, ALSO_HERE]);

export const placeOf = (cols: SectionCol[], n: ArchNode, frames: BoardFrame[] | undefined, ownHost: string | null): [number, number] => {
  const f = frameOf(n.at, (frames ?? []).filter((x) => sectionOfFrame(cols, x) !== null));
  return slotOf(laneOfKind(cols, sectionKind(n, ownHost)), f ? sectionOfFrame(cols, f) : null);
};
