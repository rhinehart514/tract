// Where each kind of card lives on the board: the lane Tidy puts it in, what it's called,
// and which copy belongs at the foot of a lane. Pure; no React.

import { frameOf } from "@core/shapes.ts";
import type { ArchNode, AssetKind, BoardFrame, NodeKind } from "@core/types.ts";
import { COLUMNS } from "../story/plain";

// What the card tool places, by lane, and each card's lane in words.
export const PLACEABLE: { kind: NodeKind; label: string }[] = COLUMNS.flatMap((col) => col.groups.map((g) => ({ kind: g.kind, label: g.label ? `${col.title}: ${g.label}` : col.title })));
// A kind's lane (left to right) and its group within the lane, for Tidy. Notes go to the right.
export const laneSlot = (k: NodeKind): [number, number] => {
  const col = COLUMNS.findIndex((c) => c.groups.some((g) => g.kind === k));
  return col < 0 ? [COLUMNS.length, 0] : [col, COLUMNS[col]?.groups.findIndex((g) => g.kind === k) ?? 0];
};

// Which lane holds copy of each kind that belongs to no card.
export const LANE_COPY: Record<string, AssetKind[]> = { Presence: ["hero", "page", "changelog"], Distribution: ["post", "email"], Growth: ["pricing"] };


// The small tag on a card: only for the side groups of a section ("Demand", "Rival", "Loop").
// A section's main cards need no tag; where they sit says it.
export const cardTag = (k: NodeKind): string => {
  const col = COLUMNS.find((c) => c.groups.some((g) => g.kind === k));
  const i = col?.groups.findIndex((g) => g.kind === k) ?? 0;
  return i > 0 ? (col?.groups[i]?.label ?? "") : "";
};

// ---------------------------------------------------------------- a card's section
// One answer for the wide board, the phone's lanes, Layers and a section's sheet.

// The board's widgets sit in Growth; a place off the product's own site is Distribution's.
export const GROWTH = COLUMNS.findIndex((c) => c.title === "Growth");
export const DISTRIBUTION = COLUMNS.findIndex((c) => c.title === "Distribution");
// A group inside a section that isn't one of its stored kinds: the channels or the bet at its
// head (-1), and cards that sit in the section's region though their kind belongs elsewhere (99).
export const HEAD_GROUP = -1;
export const ALSO_HERE = 99;

// Which section a frame is: one Tidy made (lane-N), one given a section's colour, or one named for it.
// A frame is a region; the cards inside it are that section's, whatever their kind.
export const sectionOfFrame = (f: BoardFrame): number | null => {
  const byArea = f.area ? COLUMNS.findIndex((c) => c.area === f.area) : -1;
  if (byArea >= 0) return byArea;
  // Only a lane that is one of the five: an older board's "lane-5" was its Notes, not a section.
  const lane = f.id.startsWith("lane-") ? Number(f.id.slice(5)) : -1;
  if (Number.isInteger(lane) && lane >= 0 && lane < COLUMNS.length) return lane;
  const byName = COLUMNS.findIndex((c) => c.title.toLowerCase() === f.label.trim().toLowerCase());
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

// Which section and group a kind belongs in, by kind alone.
export const laneOfKind = (k: NodeKind): [number, number] => (k === ("widget" as NodeKind) ? [GROWTH, HEAD_GROUP] : k === ("channel" as NodeKind) ? [DISTRIBUTION, HEAD_GROUP] : laneSlot(k));

// A card's section and group: the section region it sits in, else where its kind belongs. A card
// in another section's region is grouped under "Also here".
export const slotOf = (own: [number, number], held: number | null): [number, number] => (held === null || held === own[0] ? own : [held, ALSO_HERE]);

export const placeOf = (n: ArchNode, frames: BoardFrame[] | undefined, ownHost: string | null): [number, number] => {
  const f = frameOf(n.at, (frames ?? []).filter((x) => sectionOfFrame(x) !== null));
  return slotOf(laneOfKind(sectionKind(n, ownHost)), f ? sectionOfFrame(f) : null);
};

// A group's heading inside a section.
export const groupTitle = (col: number, group: number): string | null => (group === ALSO_HERE ? "Also here" : group === HEAD_GROUP ? (col === DISTRIBUTION ? "Channels" : col === GROWTH ? "Bet" : null) : (COLUMNS[col]?.groups[group]?.title ?? null));
