// Pure operations on a distribution architecture: check it, compare two, score
// one, and place nodes that have no position yet.

import type { ArchDiff, ArchEdge, ArchMetrics, ArchNode, Architecture, NodeKind } from "./types.ts";

export const problems = (a: Architecture): string[] => {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const n of a.nodes) {
    if (ids.has(n.id)) out.push(`Two nodes share the id "${n.id}".`);
    ids.add(n.id);
    if (n.kind === "surface" && !n.surface) out.push(`Surface "${n.id}" needs a surface type.`);
  }
  for (const e of a.edges) {
    if (!ids.has(e.from)) out.push(`An edge starts at "${e.from}", which isn't a node.`);
    if (!ids.has(e.to)) out.push(`An edge ends at "${e.to}", which isn't a node.`);
  }
  return out;
};

const edgeKey = (e: ArchEdge): string => `${e.from}->${e.to}`;
const FIELDS: (keyof ArchNode)[] = ["kind", "label", "status", "surface", "url", "audience", "perception", "agentReadable", "notes"];

export const diffArchitectures = (base: Architecture, next: Architecture): ArchDiff => {
  const before = new Map(base.nodes.map((n) => [n.id, n]));
  const after = new Map(next.nodes.map((n) => [n.id, n]));
  const changed: ArchDiff["changed"] = [];
  for (const [id, b] of before) {
    const a = after.get(id);
    if (!a) continue;
    const fields = FIELDS.filter((f) => JSON.stringify(b[f] ?? null) !== JSON.stringify(a[f] ?? null));
    if (fields.length) changed.push({ before: b, after: a, fields });
  }
  const be = new Set(base.edges.map(edgeKey));
  const ae = new Set(next.edges.map(edgeKey));
  return {
    added: next.nodes.filter((n) => !before.has(n.id)),
    removed: base.nodes.filter((n) => !after.has(n.id)),
    changed,
    edgesAdded: next.edges.filter((e) => !be.has(edgeKey(e))),
    edgesRemoved: base.edges.filter((e) => !ae.has(edgeKey(e))),
  };
};

// Deterministic scores any two architectures can be compared on.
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

// Columns follow the path from a person to a loop; rows stack within a column.
export const COLUMN: Record<NodeKind, number> = { audience: 0, competitor: 0, intent: 1, partner: 1, surface: 2, value: 3, conversion: 4, loop: 5 };
export const COL_W = 260;
export const ROW_H = 110;

// Unplaced nodes go in their kind's column. Within a column they're ordered by the
// average row of what feeds them, which keeps links from crossing, and each
// column is centred on the tallest one.
export const layout = (a: Architecture): Architecture => {
  const free = a.nodes.filter((n) => !n.at);
  if (free.length === 0) return a;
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
