// The portfolio with other businesses' people left out, for a command an agent may be the one running
// (src/cli.ts). Agents read every product through `look`.

import { flatDecisions, type Decision } from "../core/decide.ts";
import type { PortfolioRow } from "../core/types.ts";

// A decision that names or quotes a person, with neither: for an agent that works on another product.
const unnamed = (d: Decision): Decision => (d.kind === "find" || d.kind === "asked" || d.kind === "person" ? { ...d, title: d.kind === "find" ? "Someone said something that waits for an answer" : d.kind === "person" ? "Someone is waiting on your answer" : "People asked for what shipped", sub: "" } : d);
// The portfolio with nobody's name or words from the products `hide` says; a row's next is its first decision's title.
export const withoutPeople = (home: { products: PortfolioRow[]; decisions: Decision[] }, hide: (product: string) => boolean): { products: PortfolioRow[]; decisions: Decision[] } => {
  const clean = (d: Decision): Decision => ({ ...(hide(d.product) ? unnamed(d) : d), ...(d.group ? { group: d.group.map(clean) } : {}) });
  const titles = new Map(flatDecisions(home.decisions).map((d) => [`${d.product}\n${d.title}`, clean(d).title]));
  return { decisions: home.decisions.map(clean), products: home.products.map((r) => (r.next && hide(r.product) ? { ...r, next: titles.get(`${r.product}\n${r.next}`) ?? r.next } : r)) };
};
