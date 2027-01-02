// Where each piece of the picture goes. The order is the picture's own and never follows what's changed,
// so a thing is always found where it was; what doesn't fit is counted under one tile at the end, which
// says what's true of anything in it. Pure.

import type { Piece } from "../../../../src/core/picture.ts";
import { isStep, type ShapeId } from "../../../../src/core/shape.ts";

export interface Line {
  id: "pages" | "more" | "checks" | "steps" | "work" | "keep" | "service";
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
  // The AI's steps say more, so fewer go across.
  steps: number;
}
export const ROOMY: Room = { pages: 7, tiles: 7, deep: 2, steps: 5 };
export const SMALL: Room = { pages: 6, tiles: 6, deep: 2, steps: 4 };
export const PHONE: Room = { pages: 7, tiles: 2, deep: 4, steps: 1 };

const cut = (all: Piece[], most: number): [Piece[], Piece[]] => (all.length <= most ? [all, []] : [all.slice(0, most - 1), all.slice(most - 1)]);
// Where a person checks: found in the code, or only a page whose name says so.
export const isCheck = (p: Piece): boolean => p.is === "review" || p.maybe === "review";
type Place = "page" | "check" | "step" | "work" | "keep" | "service";
const placeOf = (p: Piece, works: boolean): Place =>
  works && isCheck(p) ? "check" : p.is === "page" ? "page" : isStep(p) ? "step" : p.is === "service" ? "service" : p.is === "data" || p.is === "timer" || p.is === "workflow" ? "keep" : "work";

export const linesOf = (pieces: readonly Piece[], room: Room, shape: ShapeId = "pages"): Line[] => {
  const works = shape === "work" || shape === "both";
  const large = shape === "pages" || shape === "both";
  const of = (...at: Place[]) => pieces.filter((p) => at.includes(placeOf(p, works)));
  const line = (id: Line["id"], all: Piece[], across: number, deep: number): Line => {
    const [shown, rest] = cut(all, across * deep);
    return { id, shown, rest, across: Math.min(across, Math.max(1, shown.length + (rest.length ? 1 : 0))) };
  };
  const pages = of("page");
  const deep = shape === "both" && room !== PHONE ? 1 : room.deep;
  const steps = (n: number) => line("steps", of("step"), room.steps, n);
  // With the work in front the line between its two sides is always drawn, so both are always there.
  const work = [line("checks", of("check"), room.steps, room === PHONE ? 4 : 1), steps(room === PHONE ? 8 : shape === "both" ? 1 : 2)];
  const more = line("more", large ? pages.slice(room.pages) : pages, room.tiles, deep);
  const front = { id: "pages" as const, shown: large ? pages.slice(0, room.pages) : [], rest: [], across: Math.min(room.pages, Math.max(1, pages.length)) };
  const all = [
    front,
    ...(works ? [...work, more] : [more, steps(room.deep)]),
    line("work", of("work", ...(works ? [] : ["check" as const])), room.tiles, shape === "parts" ? room.deep + 1 : deep),
    line("keep", of("keep"), room.tiles, deep),
    line("service", of("service"), room.tiles, 1),
  ];
  return all.filter((l) => l.shown.length || l.rest.length || (works && (l.id === "checks" || l.id === "steps")));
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
