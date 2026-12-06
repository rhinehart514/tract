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

export const diffLines = (before: string, after: string): TextDiff => {
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const head: DiffLine[] = a.slice(0, start).map((text) => ({ op: "same", text }));
  const tail: DiffLine[] = a.slice(endA).map((text) => ({ op: "same", text }));
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const mid: DiffLine[] = [];

  if (midA.length * midB.length > MAX_CELLS) {
    const inB = new Set(midB);
    const inA = new Set(midA);
    for (const text of midA) mid.push({ op: inB.has(text) ? "same" : "del", text });
    for (const text of midB) if (!inA.has(text)) mid.push({ op: "add", text });
  } else {
    // Longest common subsequence, walked from the front.
    const n = midA.length;
    const m = midB.length;
    const w = m + 1;
    const lcs = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i -= 1)
      for (let j = m - 1; j >= 0; j -= 1) lcs[i * w + j] = midA[i] === midB[j] ? (lcs[(i + 1) * w + j + 1] ?? 0) + 1 : Math.max(lcs[(i + 1) * w + j] ?? 0, lcs[i * w + j + 1] ?? 0);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) {
        mid.push({ op: "same", text: midA[i] ?? "" });
        i += 1;
        j += 1;
      } else if ((lcs[(i + 1) * w + j] ?? 0) >= (lcs[i * w + j + 1] ?? 0)) {
        mid.push({ op: "del", text: midA[i] ?? "" });
        i += 1;
      } else {
        mid.push({ op: "add", text: midB[j] ?? "" });
        j += 1;
      }
    }
    for (; i < n; i += 1) mid.push({ op: "del", text: midA[i] ?? "" });
    for (; j < m; j += 1) mid.push({ op: "add", text: midB[j] ?? "" });
  }
  const lines = [...head, ...mid, ...tail];
  return { lines, added: lines.filter((l) => l.op === "add").length, removed: lines.filter((l) => l.op === "del").length };
};
