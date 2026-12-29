// What came back for each thing a flow sent, by the ref on its links. Read every time and never kept on
// the item, so a payment that lands after it ended still counts, and the flow, the step and the track
// record can't disagree.

import type { Gtm } from "../app.ts";
import { MONEY_KINDS } from "../core/outcomes.ts";
import { itemOfRef, type Item } from "./flowstore.ts";

export interface Came {
  replied: boolean;
  paid: boolean;
  // By currency.
  money: Record<string, number>;
  // Each one with its day, for what came back lately.
  // `id` is the result's, so one that counts for two items is added up once.
  // `told`: only an agent's word, and `loose` when it gave nothing to look it up by either.
  on: { id: number; day: string; paid: boolean; currency: string | null; value: number; told: boolean; loose: boolean }[];
}
export const NOTHING: Came = { replied: false, paid: false, money: {}, on: [] };
const empty = (): Came => ({ replied: false, paid: false, money: {}, on: [] });
const add = (into: Came, c: Came): void => {
  into.replied ||= c.replied;
  into.paid ||= c.paid;
  for (const [cur, n] of Object.entries(c.money)) into.money[cur] = (into.money[cur] ?? 0) + n;
  into.on.push(...c.on);
};

export const cameBack = async (gtm: Gtm, space: string, items?: Item[]): Promise<Map<number, Came>> => {
  const out = new Map<number, Came>();
  for (const o of await gtm.outcomes.list(space)) {
    const item = itemOfRef(o.ref);
    if (item === null) continue;
    const had = out.get(item) ?? empty();
    const paid = MONEY_KINDS.includes(o.kind);
    // Money waits for a person or the tool that took it, so it's never only an agent's word.
    const told = !paid && o.createdBy.toLowerCase() !== "you";
    if (paid || o.kind === "reply") had.on.push({ id: o.id, day: o.observedAt.slice(0, 10), paid, currency: o.currency, value: o.value, told, loose: told && !o.sourceRef });
    if (o.kind === "reply") had.replied = true;
    if (MONEY_KINDS.includes(o.kind)) {
      had.paid = true;
      if (o.currency) had.money[o.currency] = (had.money[o.currency] ?? 0) + o.value;
    }
    out.set(item, had);
  }
  if (!out.size) return out;
  // A loop that started another: what came back further along counts for every one their person came through.
  const all = new Map<number, Came>();
  const of = (id: number): Came => all.get(id) ?? (all.set(id, empty()), all.get(id) as Came);
  for (const [id, c] of out) add(of(id), c);
  for (const i of items ?? (await gtm.flows.items(space))) {
    const mine = out.get(i.id);
    if (!mine) continue;
    for (const ref of i.walker.up?.refs ?? []) {
      const before = itemOfRef(ref);
      if (before !== null) add(of(before), mine);
    }
  }
  return all;
};
