// Where each piece of the picture goes. The order is the picture's own and never follows what's changed,
// so a thing is always found where it was; what doesn't fit is counted under one tile at the end, which
// says what's true of anything in it. Pure.

import type { Piece, Sort } from "../../../../src/core/picture.ts";

export interface Line {
  id: "pages" | "more" | "work" | "keep" | "service";
  shown: Piece[];
  // Counted under one tile at the end of the line.
  rest: Piece[];
  // How many tiles go across.
  across: number;
}
export interface Room {
  // Pages drawn large, tiles across in the lines below, and how many lines of those each may take.
  pages: number;
  tiles: number;
  deep: number;
}
export const ROOMY: Room = { pages: 7, tiles: 7, deep: 2 };
export const SMALL: Room = { pages: 6, tiles: 6, deep: 2 };
export const PHONE: Room = { pages: 7, tiles: 2, deep: 4 };

const cut = (all: Piece[], most: number): [Piece[], Piece[]] => (all.length <= most ? [all, []] : [all.slice(0, most - 1), all.slice(most - 1)]);
// A sort this layout has no place of its own for stands with what makes the product work.
const LINE: Partial<Record<Sort, "page" | "keep" | "service">> = { page: "page", data: "keep", timer: "keep", service: "service" };
const of = (pieces: readonly Piece[], line: "page" | "work" | "keep" | "service") => pieces.filter((p) => (LINE[p.is] ?? "work") === line);

export const linesOf = (pieces: readonly Piece[], room: Room): Line[] => {
  const pages = of(pieces, "page");
  const line = (id: Line["id"], all: Piece[], across: number, deep: number): Line => {
    const [shown, rest] = cut(all, across * deep);
    return { id, shown, rest, across: Math.min(across, Math.max(1, shown.length + (rest.length ? 1 : 0))) };
  };
  return [
    { id: "pages" as const, shown: pages.slice(0, room.pages), rest: [], across: Math.min(room.pages, Math.max(1, pages.length)) },
    line("more", pages.slice(room.pages), room.tiles, room.deep),
    line("work", of(pieces, "work"), room.tiles, room.deep),
    line("keep", of(pieces, "keep"), room.tiles, room.deep),
    line("service", of(pieces, "service"), room.tiles, 1),
  ].filter((l) => l.shown.length || l.rest.length);
};
// Where a piece can be seen: itself, or the tile it's counted under.
export const tileOf = (lines: readonly Line[], key: string): string | null => {
  for (const l of lines) {
    if (l.shown.some((p) => p.key === key)) return key;
    if (l.rest.some((p) => p.key === key)) return `more:${l.id}`;
  }
  return null;
};
// Everything tied to one piece: what it leans on and what leans on it.
export const tiedTo = (pieces: readonly Piece[], key: string): Set<string> => {
  const p = pieces.find((x) => x.key === key);
  return new Set([...(p?.on ?? []), ...pieces.filter((x) => x.on.includes(key)).map((x) => x.key)]);
};
