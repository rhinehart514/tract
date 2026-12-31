// The channel's shapes, as numbers: how thick it is for how many are there (log scale), and the paths
// between stations, drawn left to right on a desk and top to bottom on a phone. Pure.

export const MIN_THICK = 5;

// Thickness for a count, on a log scale up to `domain`. None at all is a hairline; more than the
// domain (someone dragged far) is allowed to bulge a little, never to run off.
export const thick = (n: number, domain: number, max: number): number => {
  if (!(n > 0)) return 1.5;
  const t = MIN_THICK + (max - MIN_THICK) * (Math.log10(n + 1) / Math.log10(Math.max(domain, 10) + 1));
  return Math.min(t, max * 1.16);
};

// The powers of ten worth saying on a scale key.
export const decades = (domain: number): number[] => {
  const out: number[] = [];
  for (let n = 10; n <= domain; n *= 10) out.push(n);
  return out.length > 3 ? [out[0] as number, out[Math.floor((out.length - 1) / 2)] as number, out.at(-1) as number] : out;
};

export interface Point {
  // Along the flow.
  s: number;
  // Thickness there.
  t: number;
}
export interface Frame {
  // Across the flow: where the middle of the channel is.
  c: number;
  vertical: boolean;
}
const xy = (f: Frame, s: number, d: number): string => (f.vertical ? `${n(f.c + d)} ${n(s)}` : `${n(s)} ${n(f.c + d)}`);
const n = (v: number) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);

// Where a change in thickness happens: in a neck just after the first station, not spread over the whole run.
const NECK = 0.55;
const edge = (f: Frame, a: Point, b: Point, side: 1 | -1, pinch: number): string => {
  const d0 = (a.t / 2) * side;
  const d1 = (b.t / 2) * side;
  const m = a.s + (b.s - a.s) * NECK;
  if (pinch > 0) {
    // A waist: it narrows to less than either end before opening again.
    const w = (Math.min(a.t, b.t) / 2) * (1 - pinch) * side;
    return `C ${xy(f, a.s + (m - a.s) * 0.55, d0)}, ${xy(f, m - (m - a.s) * 0.45, w)}, ${xy(f, m, w)} C ${xy(f, m + (b.s - m) * 0.45, w)}, ${xy(f, b.s - (b.s - m) * 0.55, d1)}, ${xy(f, b.s, d1)}`;
  }
  return `C ${xy(f, a.s + (m - a.s) * 0.7, d0)}, ${xy(f, a.s + (m - a.s) * 0.4, d1)}, ${xy(f, m, d1)} L ${xy(f, b.s, d1)}`;
};
// One side of the channel between two stations.
export const edgePath = (f: Frame, a: Point, b: Point, side: 1 | -1, pinch = 0): string => `M ${xy(f, a.s, (a.t / 2) * side)} ${edge(f, a, b, side, pinch)}`;
// The body between two stations.
export const bandPath = (f: Frame, a: Point, b: Point, pinch = 0): string => {
  const back = edge(f, a, b, -1, pinch);
  // The far side, walked backwards.
  const parts = back.match(/[CL][^CL]+/g) ?? [];
  let from = xy(f, a.s, -a.t / 2);
  const segs = parts.map((p) => {
    const pts = p.slice(1).split(",").map((q) => q.trim()).filter(Boolean);
    const to = pts.at(-1) as string;
    const seg = p.startsWith("L") ? `L ${from}` : `C ${pts[1]}, ${pts[0]}, ${from}`;
    from = to;
    return seg;
  });
  return `${edgePath(f, a, b, 1, pinch)} L ${xy(f, b.s, -b.t / 2)} ${segs.reverse().join(" ")} Z`;
};

// A ragged cut across the channel: where it breaks, or where what's measured stops.
export const tearPath = (f: Frame, s: number, t: number, teeth = 6, depth = 5): string => {
  const out: string[] = [];
  for (let i = 0; i <= teeth; i++) {
    const d = -t / 2 - 4 + ((t + 8) * i) / teeth;
    out.push(xy(f, s + (i % 2 ? depth : -depth), d));
  }
  return `M ${out.join(" L ")}`;
};

// A share being dragged: up (or right) raises it, three powers of ten across about a hand's width.
export const DRAG_DECADE = 110;
export const draggedShare = (from: number, moved: number): number => {
  const v = from * 10 ** (moved / DRAG_DECADE);
  return Math.min(1, Math.max(0.001, v));
};
// One press of an arrow key: a tenth of the share, and at least a tenth of a point.
export const nudged = (v: number, by: number): number => Math.min(1, Math.max(0.001, v + by * Math.max(0.001, v * 0.1)));
