// Where each kind of card lives on the board: the lane Tidy puts it in, what it's called,
// and which copy belongs at the foot of a lane. Pure; no React.

import { ALSO_HERE, HEAD_GROUP, laneOfKind as kindLane, placeOf as place, sectionOfFrame as frameSection } from "@core/sections.ts";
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
// One answer for the wide board, the phone's lanes, Layers and a section's sheet: core/sections.ts
// with the app's five sections.

export { ALSO_HERE, HEAD_GROUP, ownHostOf, sectionKind } from "@core/sections.ts";
export const GROWTH = COLUMNS.findIndex((c) => c.title === "Growth");
export const DISTRIBUTION = COLUMNS.findIndex((c) => c.title === "Distribution");
export const sectionOfFrame = (f: BoardFrame): number | null => frameSection(COLUMNS, f);
export const laneOfKind = (k: NodeKind): [number, number] => kindLane(COLUMNS, k);
export const placeOf = (n: ArchNode, frames: BoardFrame[] | undefined, ownHost: string | null): [number, number] => place(COLUMNS, n, frames, ownHost);

// A group's heading inside a section.
export const groupTitle = (col: number, group: number): string | null => (group === ALSO_HERE ? "Also here" : group === HEAD_GROUP ? (col === DISTRIBUTION ? "Channels" : col === GROWTH ? "Bet" : null) : (COLUMNS[col]?.groups[group]?.title ?? null));
