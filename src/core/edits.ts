// What a person cut from a text (offered as "avoid" rules) and what they swapped for
// something else (offered as "say this, not that" rules).
// A word-level diff, so "just checking in" is caught whole, not letter by letter.

const LITTLE = new Set("the a an and or but of to in on at for with by from as is are was were be it its this that your our their my we you they can will just".split(" "));
const tokens = (s: string): string[] => s.split(/\s+/).filter(Boolean);
const norm = (w: string): string => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

// Longest common subsequence over normalised words, in one flat table.
const align = (a: string[], b: string[]): { A: string[]; B: string[]; at: (i: number, j: number) => number } => {
  const A = a.map(norm);
  const B = b.map(norm);
  const w = B.length + 1;
  const dp = new Array<number>((A.length + 1) * w).fill(0);
  const at = (i: number, j: number): number => dp[i * w + j] ?? 0;
  for (let i = A.length - 1; i >= 0; i--) {
    for (let j = B.length - 1; j >= 0; j--) dp[i * w + j] = A[i] === B[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  }
  return { A, B, at };
};

export const removedPhrases = (before: string, after: string): string[] => {
  const a = tokens(before);
  const b = tokens(after);
  if (!a.length || a.length > 600 || b.length > 600) return [];
  const { A, B, at } = align(a, b);
  const out: string[] = [];
  let run: string[] = [];
  let i = 0;
  let j = 0;
  const flush = () => {
    const phrase = run.join(" ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (phrase.length >= 4 && run.length <= 8) out.push(phrase);
    run = [];
  };
  while (i < a.length) {
    if (j < b.length && A[i] === B[j]) {
      flush();
      i += 1;
      j += 1;
    } else if (j < b.length && at(i, j + 1) >= at(i + 1, j)) {
      j += 1;
    } else {
      run.push(a[i] ?? "");
      i += 1;
    }
  }
  flush();
  return [...new Set(out)];
};

// Short phrases a person replaced with other words: "leverage" became "use". Each side at
// most four words, so a rewritten paragraph isn't mistaken for a swap.
export const swappedPhrases = (before: string, after: string): { from: string; to: string }[] => {
  const a = tokens(before);
  const b = tokens(after);
  if (!a.length || !b.length || a.length > 600 || b.length > 600) return [];
  const { A, B, at } = align(a, b);
  const out: { from: string; to: string }[] = [];
  let gone: string[] = [];
  let came: string[] = [];
  const trim = (x: string[]) => x.join(" ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const flush = () => {
    const from = trim(gone);
    const to = trim(came);
    // A swap worth a rule trades one real phrase for another, not "your" for "safe".
    const real = (x: string) => x.split(/\s+/).some((w) => w.length >= 3 && !LITTLE.has(w.toLowerCase())) && Math.abs(gone.length - came.length) <= 1;
    if (from && to && gone.length <= 4 && came.length <= 4 && from.toLowerCase() !== to.toLowerCase() && real(from) && real(to)) out.push({ from, to });
    gone = [];
    came = [];
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && A[i] === B[j]) {
      flush();
      i += 1;
      j += 1;
    } else if (j < b.length && (i >= a.length || at(i, j + 1) >= at(i + 1, j))) {
      came.push(b[j] ?? "");
      j += 1;
    } else {
      gone.push(a[i] ?? "");
      i += 1;
    }
  }
  flush();
  return out;
};
