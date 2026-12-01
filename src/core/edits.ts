// What a person cut from a text: the phrases worth offering as "avoid" rules.
// A word-level diff, so "just checking in" is caught whole, not letter by letter.

const tokens = (s: string): string[] => s.split(/\s+/).filter(Boolean);
const norm = (w: string): string => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

export const removedPhrases = (before: string, after: string): string[] => {
  const a = tokens(before);
  const b = tokens(after);
  if (!a.length || a.length > 600 || b.length > 600) return [];
  // Longest common subsequence over normalised words, in one flat table.
  const A = a.map(norm);
  const B = b.map(norm);
  const w = B.length + 1;
  const dp = new Array<number>((A.length + 1) * w).fill(0);
  const at = (i: number, j: number): number => dp[i * w + j] ?? 0;
  for (let i = A.length - 1; i >= 0; i--) {
    for (let j = B.length - 1; j >= 0; j--) dp[i * w + j] = A[i] === B[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  }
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
