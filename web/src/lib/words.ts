// Where a check's words ("$5", "Caddy") sit in the copy, so the panel can select them for you.

export type Found = { field: "title" | "body"; from: number; to: number };

// The first place the words appear, the title before the body. A number matches whole ("$5" is not
// the start of "$50"); a name ignores case.
export const findWords = (copy: { title: string; body: string }, what: string): Found | null => {
  const w = what.trim();
  if (!w) return null;
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![\\w$])${esc}(?![\\w])`, "i");
  for (const field of ["title", "body"] as const) {
    const m = re.exec(copy[field]);
    if (m) return { field, from: m.index, to: m.index + m[0].length };
  }
  return null;
};
