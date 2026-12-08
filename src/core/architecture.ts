// Pure operations on a board: check it, and place cards that have no position yet.

import { sizeOf } from "./cards.ts";
import { isRefKind, type ArchNode, type Architecture } from "./types.ts";

// What's wrong with a board as the file would hold it (docs/adr/0023): two cards or frames with one id,
// a lens card without its pointer, a comment that isn't on a card or frame.
export const problems = (a: Architecture): string[] => {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const n of a.nodes) {
    if (ids.has(n.id)) out.push(`Two cards share the id "${n.id}".`);
    ids.add(n.id);
  }
  const frames = new Set<string>();
  for (const f of a.frames ?? []) {
    if (frames.has(f.id)) out.push(`Two frames share the id "${f.id}".`);
    frames.add(f.id);
  }
  for (const n of a.nodes) {
    if (n.kind === "note") {
      if (!n.on) out.push(`Comment "${n.id}" isn't on anything: a comment needs \`on\`, a card or a frame.`);
      else if (!ids.has(n.on) && !frames.has(n.on)) out.push(`Comment "${n.id}" is on "${n.on}", which isn't a card or a frame.`);
      continue;
    }
    if (isRefKind(n.kind)) {
      const has = n.kind === "named" ? n.value : n.kind === "copy" ? n.copy : n.kind === "fact" ? n.claim : n.source;
      if (!has) out.push(`Card "${n.id}" is a ${n.kind} card without its pointer (${n.kind === "named" ? "value" : n.kind === "copy" ? "copy" : n.kind === "fact" ? "claim" : "source"}).`);
    }
  }
  return out;
};

// Where a card with no place starts: a comment just above what it's on, every other card in a row to
// the right of everything already placed. Only where it starts; after that it goes wherever it's put.
const GAP = 40;
export const layout = (a: Architecture): Architecture => anchorTo({ ...a, nodes: a.nodes.filter((n) => n.at) }, a);

// A new version of the board keeps the old one's positions: cards already placed keep their place;
// a new comment goes just above what it's on, any other new card to the right of everything placed.
export const anchorTo = (base: Architecture, next: Architecture): Architecture => {
  const at = new Map(base.nodes.flatMap((n) => (n.at ? [[n.id, n.at] as const] : [])));
  const placed = [...base.nodes, ...next.nodes].filter((n) => n.at);
  const right = Math.max(0, ...placed.map((n) => (n.at as [number, number])[0] + sizeOf(n)[0] + GAP), ...(next.frames ?? []).map((f) => f.at[0] + f.size[0] + GAP));
  const top = placed.length ? Math.min(...placed.map((n) => (n.at as [number, number])[1])) : 0;
  let x = placed.length || next.frames?.length ? right : 0;
  const nodes = next.nodes.map((n) => {
    if (n.at) return n;
    const kept = at.get(n.id);
    if (kept) return { ...n, at: kept };
    if (n.kind !== "note") {
      const out: ArchNode = { ...n, at: [x, top] };
      x += sizeOf(n)[0] + GAP;
      at.set(n.id, out.at as [number, number]);
      return out;
    }
    return n;
  });
  // Comments last, so they can sit by a card placed just now: stacked under what they're on.
  const under = new Map<string, number>();
  const placedById = new Map(nodes.flatMap((n) => (n.at ? [[n.id, n] as const] : [])));
  return {
    ...next,
    nodes: nodes.map((n) => {
      if (n.at) return n;
      const target = n.on ? placedById.get(n.on) : undefined;
      const frame = n.on ? next.frames?.find((f) => f.id === n.on) : undefined;
      const k = under.get(n.on ?? "") ?? 0;
      under.set(n.on ?? "", k + 1);
      const [, h] = sizeOf(n);
      let at: [number, number];
      if (target?.at) at = [target.at[0], target.at[1] + sizeOf(target)[1] + GAP / 2 + k * (h + GAP / 2)];
      else if (frame) at = [frame.at[0] + GAP, frame.at[1] + GAP + k * (h + GAP / 2)];
      else {
        at = [x, top];
        x += sizeOf(n)[0] + GAP;
      }
      return { ...n, at };
    }),
  };
};

// One edit, carried onto the board as it is now: the cards that changed between
// `from` and `to` take the edit's version (added, changed or gone); everything else stays as
// `current` has it, since someone else (Claude, another window) may have changed it meanwhile.
// Saves and undo both go through this, so neither can roll back a change it didn't make.
const stable = (n: ArchNode | undefined): string => (n ? JSON.stringify(Object.fromEntries(Object.entries(n).filter(([k, v]) => k !== "by" && v !== undefined).sort(([a], [b]) => a.localeCompare(b)))) : "");
export const rebase = (current: Architecture, from: Architecture, to: Architecture): Architecture => {
  const before = new Map(from.nodes.map((n) => [n.id, n]));
  const after = new Map(to.nodes.map((n) => [n.id, n]));
  const touched = new Set([...before.keys(), ...after.keys()].filter((id) => stable(before.get(id)) !== stable(after.get(id))));
  const nodes = current.nodes.flatMap((n) => {
    if (!touched.has(n.id)) return [n];
    const mine = after.get(n.id);
    return mine ? [mine] : [];
  });
  const here = new Set(nodes.map((n) => n.id));
  for (const id of touched) {
    const mine = after.get(id);
    if (mine && !here.has(id)) nodes.push(mine);
  }
  // Frames move as one list: the edit's, if it changed them; otherwise as they are now.
  const framesChanged = JSON.stringify(from.frames ?? []) !== JSON.stringify(to.frames ?? []);
  const frames = framesChanged ? to.frames : current.frames;
  return { ...(frames?.length ? { frames } : {}), nodes };
};
