// How alike two short texts are, by shared content words (0 to 1). Used to catch
// a promise that says the same thing as a competitor's.

const STOP = new Set("a an and are as at be by for from has have in is it its of on or that the this to was were will with you your we our".split(" "));
const words = (s: string): Set<string> => new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w)));

export const similarity = (a: string, b: string): number => {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  return both / Math.min(x.size, y.size);
};
