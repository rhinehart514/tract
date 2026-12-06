// A line-level diff of two texts (two snapshots of a page). Pure.

export type DiffOp = "same" | "add" | "del";
export interface DiffLine {
  op: DiffOp;
  text: string;
}
export interface TextDiff {
  lines: DiffLine[];
  added: number;
  removed: number;
}

// Above this many cells the exact diff is too costly; lines are compared as sets instead.
const MAX_CELLS = 4_000_000;

// Lines in a that b has, in a's order, and b's new ones after: for texts too long for the exact diff.
const bySets = (a: string[], b: string[]): DiffLine[] => {
  const inA = new Set(a);
  const inB = new Set(b);
  return [...a.map((text): DiffLine => ({ op: inB.has(text) ? "same" : "del", text })), ...b.filter((t) => !inA.has(t)).map((text): DiffLine => ({ op: "add", text }))];
};

// Longest common subsequence, walked from the front.
const byLcs = (a: string[], b: string[]): DiffLine[] => {
  const [n, m, w] = [a.length, b.length, b.length + 1];
  const lcs = new Uint32Array((n + 1) * w);
  const at = (i: number, j: number) => lcs[i * w + j] ?? 0;
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) lcs[i * w + j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  const step = (i: number, j: number): DiffOp => {
    if (i < n && j < m && a[i] === b[j]) return "same";
    return i < n && (j >= m || at(i + 1, j) >= at(i, j + 1)) ? "del" : "add";
  };
  const out: DiffLine[] = [];
  for (let [i, j] = [0, 0]; i < n || j < m; ) {
    const op = step(i, j);
    out.push({ op, text: (op === "add" ? b[j] : a[i]) ?? "" });
    if (op !== "add") i += 1;
    if (op !== "del") j += 1;
  }
  return out;
};

export const diffLines = (before: string, after: string): TextDiff => {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let [endA, endB] = [a.length, b.length];
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) [endA, endB] = [endA - 1, endB - 1];
  const [midA, midB] = [a.slice(start, endA), b.slice(start, endB)];
  const same = (xs: string[]) => xs.map((text): DiffLine => ({ op: "same", text }));
  const mid = midA.length * midB.length > MAX_CELLS ? bySets(midA, midB) : byLcs(midA, midB);
  const lines = [...same(a.slice(0, start)), ...mid, ...same(a.slice(endA))];
  return { lines, added: lines.filter((l) => l.op === "add").length, removed: lines.filter((l) => l.op === "del").length };
};
