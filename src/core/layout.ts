// The board as a diagram: a layered layout, the way flowchart tools draw a graph. Sections run
// left to right (Market, Product, Presence, Distribution, Growth); a section is one column with
// its groups stacked in order, and a column taller than a few cards wraps into a second one. Cards are
// ordered so linked cards sit level with each other (barycenter sweeps, as in Sugiyama layouts),
// which cuts the crossings, then each column is stacked tight and centred. Pure: positions in,
// positions out.

export interface LayoutNode {
  id: string;
  // Its section, left to right, and its group within the section.
  col: number;
  group: number;
  w: number;
  h: number;
  // Where it sits now: the first ordering, before links reorder it.
  y: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
}

export interface Section {
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutOptions {
  // Space between sections, between columns inside one, and between cards in a column.
  sectionGap: number;
  columnGap: number;
  rowGap: number;
  // How many cards a column holds before it wraps into a second.
  maxRows: number;
  // Room inside a section's frame around its cards.
  pad: number;
}

const DEFAULTS: LayoutOptions = { sectionGap: 96, columnGap: 56, rowGap: 40, maxRows: 7, pad: 24 };

export function layered(nodes: LayoutNode[], edges: LayoutEdge[], options: Partial<LayoutOptions> = {}): { at: Record<string, [number, number]>; sections: Section[] } {
  const o = { ...DEFAULTS, ...options };
  if (!nodes.length) return { at: {}, sections: [] };
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const near = new Map<string, string[]>();
  for (const e of edges) {
    if (!byId.has(e.from) || !byId.has(e.to) || e.from === e.to) continue;
    near.set(e.from, [...(near.get(e.from) ?? []), e.to]);
    near.set(e.to, [...(near.get(e.to) ?? []), e.from]);
  }

  // Columns: one per section, its groups stacked in order, each starting in today's order. A
  // section is one column, like a subgraph, so the diagram stays about as tall as it is wide.
  const groups = new Map<number, LayoutNode[]>();
  for (const n of [...nodes].sort((a, b) => a.col - b.col || a.group - b.group || a.y - b.y)) groups.set(n.col, [...(groups.get(n.col) ?? []), n]);
  // A tall group wraps: the links decide which card goes in which half, after ordering.
  type Column = { col: number; ids: string[]; x: number; w: number };
  const columns: Column[] = [];
  for (const list of groups.values()) {
    const parts = Math.ceil(list.length / o.maxRows);
    const per = Math.ceil(list.length / parts);
    for (let i = 0; i < parts; i++) columns.push({ col: list[0]?.col ?? 0, ids: list.slice(i * per, (i + 1) * per).map((n) => n.id), x: 0, w: 0 });
  }

  // Left to right: a wider gap where a new section starts.
  let x = 0;
  columns.forEach((c, i) => {
    if (i > 0) x += columns[i - 1]?.col === c.col ? o.columnGap : o.sectionGap;
    c.x = x;
    c.w = Math.max(...c.ids.map((id) => byId.get(id)?.w ?? 0));
    x += c.w;
  });
  const colOf = new Map<string, Column>();
  for (const c of columns) for (const id of c.ids) colOf.set(id, c);

  // A column's cards stacked from the top, in its current order.
  const y = new Map<string, number>();
  const stack = (c: Column) => {
    let at = 0;
    for (const id of c.ids) {
      y.set(id, at);
      at += (byId.get(id)?.h ?? 0) + o.rowGap;
    }
  };
  columns.forEach(stack);
  const mid = (id: string) => (y.get(id) ?? 0) + (byId.get(id)?.h ?? 0) / 2;
  // Where a card's links pull it: the middle of the cards it's linked to in other columns.
  const pull = (id: string): number | null => {
    const others = (near.get(id) ?? []).filter((m) => colOf.get(m) !== colOf.get(id));
    return others.length ? others.reduce((s, m) => s + mid(m), 0) / others.length : null;
  };

  // Order: sweep right, then left, a few times; each column sorts by where its links pull it.
  for (let sweep = 0; sweep < 6; sweep++) {
    const order = sweep % 2 === 0 ? columns : [...columns].reverse();
    for (const c of order) {
      // Groups stay together, in their order; inside a group, cards follow their links.
      const keyed = c.ids.map((id, i) => ({ id, g: byId.get(id)?.group ?? 0, k: pull(id) ?? mid(id), i }));
      keyed.sort((a, b) => a.g - b.g || a.k - b.k || a.i - b.i);
      c.ids = keyed.map((e) => e.id);
      stack(c);
    }
  }

  // Height: each column stacked tight in that order and centred on the tallest, the way a
  // flowchart centres its ranks. The order already lines linked cards up; no gaps open to do it.
  const heightOf = (c: Column) => c.ids.reduce((sum, id) => sum + (byId.get(id)?.h ?? 0), 0) + o.rowGap * Math.max(0, c.ids.length - 1);
  const tallest = Math.max(...columns.map(heightOf));
  for (const c of columns) {
    let at = (tallest - heightOf(c)) / 2;
    for (const id of c.ids) {
      y.set(id, at);
      at += (byId.get(id)?.h ?? 0) + o.rowGap;
    }
  }

  // Everything starts at the top: the highest card sits at 0.
  const top = Math.min(...nodes.map((n) => y.get(n.id) ?? 0));
  const at: Record<string, [number, number]> = {};
  for (const n of nodes) at[n.id] = [Math.round(colOf.get(n.id)?.x ?? 0), Math.round((y.get(n.id) ?? 0) - top)];

  // A frame around each section's cards.
  const sections: Section[] = [];
  for (const col of [...new Set(columns.map((c) => c.col))]) {
    const ids = nodes.filter((n) => n.col === col).map((n) => n.id);
    const x0 = Math.min(...ids.map((id) => at[id]?.[0] ?? 0));
    const x1 = Math.max(...ids.map((id) => (at[id]?.[0] ?? 0) + (byId.get(id)?.w ?? 0)));
    const y0 = Math.min(...ids.map((id) => at[id]?.[1] ?? 0));
    const y1 = Math.max(...ids.map((id) => (at[id]?.[1] ?? 0) + (byId.get(id)?.h ?? 0)));
    sections.push({ col, x: x0 - o.pad, y: y0 - o.pad, w: x1 - x0 + o.pad * 2, h: y1 - y0 + o.pad * 2 });
  }
  return { at, sections };
}
