// The board as a bento: each section is a soft region sized by what's in it, and the regions pack into
// rows that fill one width, so the board reads as a few big areas instead of five rigid columns.
// Inside a region its groups (People, Demand, Rivals) sit one under another, each a loose cluster:
// a few columns, every other one set a little lower, so it reads as a cluster and not as a table.
// Where a card sits is what section it's in afterwards (a frame holds the cards inside it); this
// only gives a good first arrangement. Pure: positions in, positions out.

export interface LayoutNode {
  id: string;
  // Its section and its group within the section.
  col: number;
  group: number;
  w: number;
  h: number;
  // Where it sits now: the order it keeps inside its group.
  y: number;
}

export interface Section {
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutOptions {
  // Space between regions, and between cards in a cluster.
  gap: number;
  cardGap: number;
  // Every other column of a cluster sits this much lower.
  stagger: number;
  // Space between two groups in a region, and the room above each for its heading (only in a region
  // with more than one group).
  groupGap: number;
  groupHead: number;
  // The most columns a cluster spreads over.
  maxCols: number;
  // Room inside a region around its cards, and above them for the region's own band.
  pad: number;
  sectionHead: number;
  // How much wider than tall the whole board aims to be.
  aspect: number;
}

const DEFAULTS: LayoutOptions = { gap: 64, cardGap: 28, stagger: 28, groupGap: 40, groupHead: 0, maxCols: 3, pad: 24, sectionHead: 0, aspect: 1.7 };

type Box = { col: number; w: number; h: number; at: Map<string, [number, number]> };

export function bento(nodes: LayoutNode[], options: Partial<LayoutOptions> = {}): { at: Record<string, [number, number]>; sections: Section[] } {
  const o = { ...DEFAULTS, ...options };
  if (!nodes.length) return { at: {}, sections: [] };

  // Each region, laid out on its own: groups one under another, each a staggered cluster.
  const bySection = new Map<number, LayoutNode[]>();
  for (const n of [...nodes].sort((a, b) => a.col - b.col || a.group - b.group || a.y - b.y)) bySection.set(n.col, [...(bySection.get(n.col) ?? []), n]);
  const boxes: Box[] = [];
  for (const [col, list] of bySection) {
    const groups: LayoutNode[][] = [];
    for (const n of list) {
      const last = groups[groups.length - 1];
      if (last?.[0]?.group === n.group) last.push(n);
      else groups.push([n]);
    }
    const head = groups.length > 1 ? o.groupHead : 0;
    const at = new Map<string, [number, number]>();
    let top = o.pad + o.sectionHead;
    let width = 0;
    groups.forEach((g, gi) => {
      if (gi > 0) top += o.groupGap;
      top += head;
      const cols = Math.min(o.maxCols, Math.max(1, Math.round(Math.sqrt(g.length * 0.9))));
      const cw = Math.max(...g.map((n) => n.w));
      const bottoms = Array.from({ length: cols }, (_, c) => top + (c % 2 ? o.stagger : 0));
      g.forEach((n, i) => {
        const c = i % cols;
        at.set(n.id, [o.pad + c * (cw + o.cardGap), bottoms[c] ?? top]);
        bottoms[c] = (bottoms[c] ?? top) + n.h + o.cardGap;
      });
      width = Math.max(width, cols * cw + (cols - 1) * o.cardGap);
      top = Math.max(...bottoms) - o.cardGap;
    });
    boxes.push({ col, w: width + o.pad * 2, h: top + o.pad, at });
  }

  // Rows that fill one width: as wide as the widest region, or wider when there's a lot, so the
  // whole board comes out about `aspect` times as wide as it is tall.
  const area = boxes.reduce((s, b) => s + b.w * b.h, 0);
  const W = Math.max(...boxes.map((b) => b.w), Math.sqrt(area * o.aspect));
  const rows: Box[][] = [];
  let row: Box[] = [];
  let rowW = 0;
  for (const b of boxes) {
    if (row.length && rowW + o.gap + b.w > W) {
      rows.push(row);
      row = [];
      rowW = 0;
    }
    rowW += (row.length ? o.gap : 0) + b.w;
    row.push(b);
  }
  if (row.length) rows.push(row);
  const full = Math.max(...rows.map((r) => r.reduce((s, b) => s + b.w, 0) + o.gap * (r.length - 1)));

  // Each row stretched to the same width and its own height: regions grow to fill it, their cards
  // centred across the room they gained, like tiles in a bento.
  const out: Record<string, [number, number]> = {};
  const sections: Section[] = [];
  let y = 0;
  for (const r of rows) {
    const h = Math.max(...r.map((b) => b.h));
    const natural = r.reduce((s, b) => s + b.w, 0);
    const room = full - o.gap * (r.length - 1);
    let x = 0;
    for (const b of r) {
      const w = (b.w / natural) * room;
      // Centred across the room it gained; kept at the top, under the region's band.
      const dx = (w - b.w) / 2;
      for (const [id, p] of b.at) out[id] = [Math.round(x + p[0] + dx), Math.round(y + p[1])];
      sections.push({ col: b.col, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
      x += w + o.gap;
    }
    y += h + o.gap;
  }
  return { at: out, sections };
}
