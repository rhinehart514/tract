// Which places and things to do a few typed letters mean, best first. Pure.

export interface Findable {
  id: string;
  name: string;
  group: string;
  // Other words it goes by.
  also?: string;
}
const plain = (s: string): string => s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}$ ]+/gu, " ").trim();

// How well it fits: the start of its name, then the start of a word in it, then anywhere, then its other
// words, then its first letters ("sbs" is "Side by side"). Every typed word has to fit somewhere.
export const fit = (r: Pick<Findable, "name" | "also">, typed: string): number => {
  const [q, name, also] = [plain(typed), plain(r.name), plain(r.also ?? "")];
  if (!q) return 1;
  if (name.startsWith(q)) return 6;
  const words = name.split(/\s+/);
  const each = q.split(/\s+/);
  if (each.every((w) => words.some((n) => n.startsWith(w)))) return 5;
  if (name.includes(q)) return 4;
  if (words.map((w) => w[0]).join("").startsWith(q.replaceAll(" ", ""))) return 3;
  return each.every((w) => words.some((n) => n.startsWith(w)) || also.split(/\s+/).some((n) => n.startsWith(w))) ? 2 : 0;
};

const MOST = { all: 14, typed: 9 };
// Kept in their groups, the group with the best fit first, so the list never repeats a heading.
export const matches = <T extends Findable>(rows: readonly T[], typed: string): T[] => {
  const scored = rows.map((r, i) => ({ r, i, n: fit(r, typed) })).filter((x) => x.n > 0);
  const best = [...scored].sort((a, b) => b.n - a.n || a.i - b.i).slice(0, typed.trim() ? MOST.typed : MOST.all);
  const groups = [...new Set(best.map((x) => x.r.group))];
  return groups.flatMap((g) => best.filter((x) => x.r.group === g).map((x) => x.r));
};
