// A plain name for an approach nobody named, from what makes it differ from what the business is now
// (docs/adr/0055). Worked out on read and never written: rename it and the name given is shown. Pure.

export interface Sided {
  id: string;
  name: string;
  main: boolean;
  offer: { price: string; promise: string; offer: string; audiences: { who: string }[] };
}

// What a new one is called before anyone names it.
const UNNAMED = /^(untitled|(new )?(gtm|approach|version|page))?( ?\(?\d+\)?)?$/i;
const PLACEHOLDER = /^(new group of people|someone new|new audience)$/i;
const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim().replace(/[.;:,]+$/, "");
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
const low = (s: string) => s.trim().toLowerCase();

const differs = (b: Sided, main: Sided | undefined, cards: string[], mainCards: string[]): string => {
  const m = main?.offer;
  if (b.offer.price && low(b.offer.price) !== low(m?.price ?? "")) return `At ${clip(b.offer.price, 40)}`;
  const theirs = new Set((m?.audiences ?? []).map((a) => low(a.who)));
  const who = b.offer.audiences.map((a) => a.who.trim()).find((w) => w && !PLACEHOLDER.test(w) && !theirs.has(low(w)));
  if (who) return `For ${clip(who.split(/[,;(—–]| who | that /)[0] ?? who, 40)}`;
  if (b.offer.promise && low(b.offer.promise) !== low(m?.promise ?? "")) return clip(b.offer.promise, 50);
  if (b.offer.offer && low(b.offer.offer) !== low(m?.offer ?? "")) return clip(b.offer.offer, 50);
  const had = new Set(mainCards.map(low));
  const card = cards.find((c) => c.trim() && !had.has(low(c)) && !PLACEHOLDER.test(c.trim()));
  if (card) return `Tries “${clip(card, 40)}”`;
  return "Nothing different yet";
};

// The same list with every unnamed or twice-used name replaced. `cards`: what's on each one's board.
export const plainNames = <B extends Sided>(all: B[], cards: Record<string, string[]> = {}): B[] => {
  const main = all.find((b) => b.main);
  const times = new Map<string, number>();
  for (const b of all) times.set(low(b.name), (times.get(low(b.name)) ?? 0) + 1);
  const taken = new Set(all.filter((b) => b.main || (!UNNAMED.test(b.name.trim()) && times.get(low(b.name)) === 1)).map((b) => low(b.name)));
  return all.map((b) => {
    if (b.main || (!UNNAMED.test(b.name.trim()) && times.get(low(b.name)) === 1)) return b;
    const base = UNNAMED.test(b.name.trim()) ? differs(b, main, cards[b.id] ?? [], main ? (cards[main.id] ?? []) : []) : b.name;
    let name = base;
    for (let i = 2; taken.has(low(name)); i++) name = `${base} (${i})`;
    taken.add(low(name));
    return { ...b, name };
  });
};
