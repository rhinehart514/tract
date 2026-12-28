// Which idea is read first, worked out from what's behind each one every time someone looks. Nothing here
// is kept: when a page is found or a guess moves, the order moves with it.

export interface Standing {
  // Pages the words were found on, for it and against it.
  for: number;
  against: number;
  // What's left in the first month if its guesses hold; null when nobody has put any in.
  left: number | null;
}
// Pages for it less pages against it, then the most pages for it, then the most money on paper. One with
// no sums comes after any with them, and a tie stays in the order it came.
export const stronger = (a: Standing, b: Standing): number =>
  b.for - b.against - (a.for - a.against) || b.for - a.for || Number(a.left === null) - Number(b.left === null) || (b.left ?? 0) - (a.left ?? 0);

// What the first of them can honestly be called, and why it's first. "Strongest" takes more pages for it
// than against it: before that it's only the best on paper, the least argued with, or the newest.
export const whyFirst = (all: Standing[]): { called: string; why: string } => {
  const [first] = [...all].sort(stronger);
  const of = all.length > 1 ? ` of ${all.length}` : "";
  if (!first) return { called: "", why: "" };
  if (first.for > first.against) return { called: of ? `Strongest${of}` : "The only idea so far", why: "Most pages for it, less the pages against. Money settles a tie." };
  if (all.some((x) => x.for + x.against > 0))
    return first.for + first.against > 0 ? { called: of ? `Least argued against${of}` : "The only idea so far", why: `As many pages against ${of ? "every one" : "it"} as for it, or more.` } : { called: of ? `Nothing against it yet${of ? `, first${of}` : ""}` : "The only idea so far", why: "No page has been found on it either way." };
  if (first.left !== null) return { called: of ? `Best on paper${of}` : "The only idea so far", why: "No page backs any of it yet. Ordered by what's left if the guesses hold." };
  return { called: of ? `Newest${of}` : "The only idea so far", why: "No page backs any of it yet, and nobody has put numbers in." };
};
