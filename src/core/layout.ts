// The board as a diagram: sections as lanes, left to right (Market, Product, Presence, Distribution,
// Growth), every lane starting at the same top so their headings read as one row. Inside a lane its
// groups (People, Demand, Rivals) stack in order, each under room for its own heading, and a group
// taller than a few cards wraps into a grid. Cards in a group are ordered so linked cards sit level
// with each other (barycenter sweeps, as in Sugiyama layouts), which cuts the crossings. Every lane's
// frame is as tall as the tallest, like swimlanes. Pure: positions in, positions out.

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
  // Space between sections, between columns inside a group, and between cards in a column.
  sectionGap: number;
  columnGap: number;
  rowGap: number;
  // Space between two groups in a section, and the room above each group for its heading
  // (only in a section with more than one group).
  groupGap: number;
  groupHead: number;
  // How many cards a column holds before its group wraps into another column.
  maxRows: number;
  // Room inside a section's frame around its cards, and above them for the section's own band
  // (how it's doing, drawn inside the frame's top).
  pad: number;
  sectionHead: number;
}

const DEFAULTS: LayoutOptions = { sectionGap: 96, columnGap: 40, rowGap: 32, groupGap: 40, groupHead: 0, maxRows: 7, pad: 24, sectionHead: 0 };

type Group = { col: number; group: number; ids: string[]; cols: number };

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
  const h = (id: string) => byId.get(id)?.h ?? 0;
  const w = (id: string) => byId.get(id)?.w ?? 0;

  // Sections, each a list of groups in order, each group starting in today's order.
  const sections = new Map<number, Group[]>();
  for (const n of [...nodes].sort((a, b) => a.col - b.col || a.group - b.group || a.y - b.y)) {
    const list = sections.get(n.col) ?? [];
    const last = list[list.length - 1];
    if (last?.group === n.group) last.ids.push(n.id);
    else list.push({ col: n.col, group: n.group, ids: [n.id], cols: 1 });
    sections.set(n.col, list);
  }
  for (const list of sections.values()) for (const g of list) g.cols = Math.ceil(g.ids.length / o.maxRows);

  // Left to right: each section as wide as its widest group (a wrapped group is a grid).
  const colW = (g: Group) => Math.max(...g.ids.map(w));
  const groupW = (g: Group) => g.cols * colW(g) + (g.cols - 1) * o.columnGap;
  const sectionX = new Map<number, number>();
  let x = 0;
  for (const [col, list] of sections) {
    sectionX.set(col, x);
    x += Math.max(...list.map(groupW)) + o.sectionGap;
  }

  // Places every card of a section from its current order: groups top to bottom, each under its
  // heading's room, a wrapped group filled column by column.
  const at = new Map<string, [number, number]>();
  const place = (col: number) => {
    const list = sections.get(col) ?? [];
    const head = list.length > 1 ? o.groupHead : 0;
    let top = 0;
    list.forEach((g, gi) => {
      if (gi > 0) top += o.groupGap;
      top += head;
      const per = Math.ceil(g.ids.length / g.cols);
      let bottom = top;
      for (let c = 0; c < g.cols; c++) {
        let y = top;
        for (const id of g.ids.slice(c * per, (c + 1) * per)) {
          at.set(id, [(sectionX.get(col) ?? 0) + c * (colW(g) + o.columnGap), y]);
          y += h(id) + o.rowGap;
        }
        bottom = Math.max(bottom, y - o.rowGap);
      }
      top = bottom;
    });
  };
  for (const col of sections.keys()) place(col);

  // Order: sweep right, then left, a few times; inside each group, cards sort by where their links
  // to other sections pull them. Groups never mix.
  const mid = (id: string) => (at.get(id)?.[1] ?? 0) + h(id) / 2;
  const pull = (id: string): number | null => {
    const others = (near.get(id) ?? []).filter((m) => byId.get(m)?.col !== byId.get(id)?.col);
    return others.length ? others.reduce((s, m) => s + mid(m), 0) / others.length : null;
  };
  const cols = [...sections.keys()];
  for (let sweep = 0; sweep < 6; sweep++) {
    for (const col of sweep % 2 === 0 ? cols : [...cols].reverse()) {
      for (const g of sections.get(col) ?? []) {
        const keyed = g.ids.map((id, i) => ({ id, k: pull(id) ?? mid(id), i }));
        keyed.sort((a, b) => a.k - b.k || a.i - b.i);
        g.ids = keyed.map((e) => e.id);
      }
      place(col);
    }
  }

  // A frame around each section, all as tall as the tallest, so the lanes read as one table.
  const out: Record<string, [number, number]> = {};
  for (const n of nodes) {
    const p = at.get(n.id) ?? [0, 0];
    out[n.id] = [Math.round(p[0]), Math.round(p[1])];
  }
  const bottom = Math.max(...nodes.map((n) => (out[n.id]?.[1] ?? 0) + n.h));
  const frames: Section[] = [];
  for (const [col, list] of sections) {
    const x0 = sectionX.get(col) ?? 0;
    frames.push({ col, x: x0 - o.pad, y: -o.pad - o.sectionHead, w: Math.max(...list.map(groupW)) + o.pad * 2, h: bottom + o.pad * 2 + o.sectionHead });
  }
  return { at: out, sections: frames };
}
