// What dropping one surface, or a thing out of one, onto another does. Pure.

import type { Op, Surface } from "../../../../src/core/workspace.ts";

const LISTS = ["list", "canvas", "compare", "document"];
// Two that hold the same sort of things become one; anything else goes side by side.
export const combines = (a: Surface, b: Surface): boolean => (a.shows === "system" && b.shows === "system" && a.at?.[0] === b.at?.[0] && Boolean(a.steps) && Boolean(b.steps)) || (a.shows === "list" && b.shows === "list" && a.as === b.as && Boolean(a.at?.length) && Boolean(b.at?.length));

export const dropOps = (surfaces: Surface[], from: string, to: string, where: "before" | "after" | "onto"): Op[] => {
  const a = surfaces.find((x) => x.id === from);
  const b = surfaces.find((x) => x.id === to);
  if (!a || !b || a === b) return [];
  const rest = surfaces.filter((x) => x.id !== from);
  const at = rest.findIndex((x) => x.id === to);
  if (where === "before") return [{ move: from, after: rest[at - 1]?.id ?? null }];
  if (where === "after") return [{ move: from, after: to }];
  if (combines(a, b)) {
    if (b.shows === "system") return [{ set: { id: to, steps: [...new Set([...(b.steps ?? []), ...(a.steps ?? [])])] } }, { drop: from }];
    return [{ set: { id: to, at: [...new Set([...(b.at ?? []), ...(a.at ?? [])])].slice(0, 100), why: { ...(a.why ?? {}), ...(b.why ?? {}) }, name: `${b.name} and ${a.name.charAt(0).toLowerCase()}${a.name.slice(1)}`.slice(0, 80) } }, { drop: from }];
  }
  return [{ move: from, after: to }, { set: { id: to, w: 6 } }, { set: { id: from, w: 6 } }];
};

// A thing dragged out: into a surface that holds things, or onto the bench as a surface of its own.
export const thingOps = (surfaces: Surface[], thing: { at: string; name: string }, to: string | null, newId: string): Op[] => {
  const b = surfaces.find((x) => x.id === to);
  if (b && LISTS.includes(b.shows) && !b.look) {
    if (b.at?.includes(thing.at)) return [];
    if (b.shows === "document") return [{ set: { id: b.id, text: `${(b.text ?? "").trimEnd()}\n\n[[${thing.at}]]`, at: [...(b.at ?? []), thing.at] }, over: b.text ?? "" }];
    return [{ set: { id: b.id, at: [...(b.at ?? []), thing.at] } }];
  }
  return [{ put: { id: newId, shows: "list", name: thing.name.slice(0, 80), at: [thing.at], w: 6 }, ...(b ? { after: b.id } : {}) }];
};
