// Pure operations on a board: check it, score it, and place cards that have no
// position yet.

import type { ArchEdge, ArchMetrics, ArchNode, Architecture, NodeKind } from "./types.ts";

export const problems = (a: Architecture): string[] => {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const n of a.nodes) {
    if (ids.has(n.id)) out.push(`Two nodes share the id "${n.id}".`);
    ids.add(n.id);
    if (n.kind === "surface" && !n.surface) out.push(`Surface "${n.id}" needs a surface type.`);
  }
  const frames = new Set<string>();
  for (const f of a.frames ?? []) {
    if (frames.has(f.id)) out.push(`Two frames share the id "${f.id}".`);
    frames.add(f.id);
  }
  for (const e of a.edges) {
    if (!ids.has(e.from)) out.push(`An edge starts at "${e.from}", which isn't a node.`);
    if (!ids.has(e.to)) out.push(`An edge ends at "${e.to}", which isn't a node.`);
  }
  return out;
};

const edgeKey = (e: ArchEdge): string => `${e.from}->${e.to}`;

// People, needs and promises have no status of their own; only what you build and who could send them do.
export const hasStatus = (k: NodeKind): boolean => k === "surface" || k === "conversion" || k === "loop" || k === "partner";
export const metrics = (a: Architecture, evidenced: Set<string>): ArchMetrics => {
  const linked = new Set(a.edges.flatMap((e) => [e.from, e.to]));
  const surfaces = a.nodes.filter((n) => n.kind === "surface");
  const audiences = a.nodes.filter((n) => n.kind === "audience");
  // An audience is reached when some edge path leads from it to a surface.
  const reaches = (from: string, seen = new Set<string>()): boolean => {
    if (seen.has(from)) return false;
    seen.add(from);
    return a.edges.filter((e) => e.from === from).some((e) => a.nodes.find((n) => n.id === e.to)?.kind === "surface" || reaches(e.to, seen));
  };
  return {
    surfaces: surfaces.length,
    liveSurfaces: surfaces.filter((n) => n.status === "live").length,
    agentReadable: a.nodes.filter((n) => n.agentReadable).length,
    loops: a.nodes.filter((n) => n.kind === "loop").length,
    audiencesReached: audiences.filter((n) => reaches(n.id)).length,
    audiences: audiences.length,
    withEvidence: a.nodes.filter((n) => evidenced.has(n.id)).length,
    orphans: a.nodes.filter((n) => !linked.has(n.id)).length,
    ideas: a.nodes.filter((n) => n.status === "idea").length,
  };
};

// The four lanes, left to right: who, where, proof, pay; sticky notes to the right of them.
// Rows stack within a lane. Only where a card starts; after that it goes wherever it's put.
export const COLUMN: Record<NodeKind, number> = { audience: 0, intent: 0, competitor: 0, surface: 1, partner: 1, value: 2, conversion: 3, loop: 3, note: 4 };
export const COL_W = 320;
export const ROW_H = 150;

// Unplaced nodes go in their kind's column. Within a column they're ordered by the
// average row of what feeds them, which keeps links from crossing, and each
// column is centred on the tallest one.
export const layout = (a: Architecture): Architecture => {
  const free = a.nodes.filter((n) => !n.at);
  if (free.length === 0) return a;
  // On a board that's already placed, new blocks go under their column, never on top of a block.
  if (free.length < a.nodes.length) return anchorTo({ ...a, nodes: a.nodes.filter((n) => n.at) }, a);
  const cols = new Map<number, ArchNode[]>();
  for (const n of free) cols.set(COLUMN[n.kind], [...(cols.get(COLUMN[n.kind]) ?? []), n]);
  const tallest = Math.max(...[...cols.values()].map((c) => c.length));
  const row = new Map<string, number>();
  for (const col of [...cols.keys()].sort((x, y) => x - y)) {
    const nodes = cols.get(col) ?? [];
    const score = (n: ArchNode): number => {
      const feeds = a.edges.filter((e) => e.to === n.id && row.has(e.from)).map((e) => row.get(e.from) as number);
      return feeds.length ? feeds.reduce((x, y) => x + y, 0) / feeds.length : Number.POSITIVE_INFINITY;
    };
    const order = nodes.map((n, i) => ({ n, i, s: score(n) })).sort((x, y) => x.s - y.s || x.i - y.i);
    const offset = (tallest - nodes.length) / 2;
    order.forEach(({ n }, i) => row.set(n.id, offset + i));
  }
  return { ...a, nodes: a.nodes.map((n) => (n.at ? n : { ...n, at: [COLUMN[n.kind] * COL_W, Math.round((row.get(n.id) ?? 0) * ROW_H)] as [number, number] })) };
};

// A new version of the board keeps the old one's positions: cards already placed keep
// their place; new ones go to the bottom of their kind's column.
export const anchorTo = (base: Architecture, next: Architecture): Architecture => {
  const at = new Map(base.nodes.flatMap((n) => (n.at ? [[n.id, n.at] as const] : [])));
  const bottom = new Map<number, number>();
  const all = [...base.nodes, ...next.nodes.filter((n) => n.at)];
  for (const n of all) if (n.at) bottom.set(COLUMN[n.kind], Math.max(bottom.get(COLUMN[n.kind]) ?? -ROW_H, n.at[1]));
  return {
    ...next,
    nodes: next.nodes.map((n) => {
      if (n.at) return n;
      const kept = at.get(n.id);
      if (kept) return { ...n, at: kept };
      const col = COLUMN[n.kind];
      const y = (bottom.get(col) ?? -ROW_H) + ROW_H;
      bottom.set(col, y);
      return { ...n, at: [col * COL_W, y] as [number, number] };
    }),
  };
};

export { edgeKey };

// One edit, carried onto the board as it is now: the cards and links that changed between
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
  const ids = new Set(nodes.map((n) => n.id));
  const fromE = new Set(from.edges.map(edgeKey));
  const toE = new Set(to.edges.map(edgeKey));
  const edges = [...current.edges.filter((e) => toE.has(edgeKey(e)) || !fromE.has(edgeKey(e))), ...to.edges.filter((e) => !fromE.has(edgeKey(e)))];
  const seen = new Set<string>();
  // Frames move as one list: the edit's, if it changed them; otherwise as they are now.
  const framesChanged = JSON.stringify(from.frames ?? []) !== JSON.stringify(to.frames ?? []);
  const frames = framesChanged ? to.frames : current.frames;
  return {
    ...(frames?.length ? { frames } : {}),
    nodes,
    edges: edges.filter((e) => {
      const k = edgeKey(e);
      if (seen.has(k) || !ids.has(e.from) || !ids.has(e.to)) return false;
      seen.add(k);
      return true;
    }),
  };
};
