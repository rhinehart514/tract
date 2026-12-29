// Payments as a tool or its export showed them. Each keeps its own id, so the same one read twice is one,
// and nothing here is money earned: that's a result a person or the tool confirmed (./money.ts).

import { shortDay } from "../core/dates.ts";
import { moneyWords } from "../core/outcomes.ts";
import { oneLine } from "../protocol/words.ts";
import type { Address, Day, PaymentRead } from "../protocol/types.ts";
import type { Ctx } from "./kinds.ts";
import { allows, saidAt } from "./said.ts";

export const paymentWords = (p: PaymentRead): string => oneLine(`${p.id}: ${moneyWords(p.currency, p.amount)} ${p.state}${p.refund ? ` (refund ${p.refund})` : ""}${p.who ? `, ${p.who}` : ""}${p.day ? `, ${shortDay(p.day)}` : ""}`);

export interface Read extends PaymentRead {
  from: string;
  at: Address;
  read: Day;
}
// "cs_live_a1B2c3" is one payment wherever it's read, and agents name the same place differently ("Stripe",
// "stripe.csv"). "1001" could be anybody's, so that one is only itself within where it was read.
const ownId = (id: string): boolean => id.length >= 10 && /[a-z]/i.test(id) && /\d/.test(id);
export const paymentMark = (id: string, from: string): string => JSON.stringify(ownId(id) ? [id] : [id, from.trim().toLowerCase()]);
// The latest reading of each, newest first, less the ones already counted: `confirmed` is the marks of
// what results carry. `told` is every statement these came from, so none is told again as it once was.
export const paymentsRead = async (c: Ctx, confirmed: ReadonlySet<string>): Promise<{ open: Read[]; told: Set<Address> }> => {
  const people = allows(c.from.people, c.product);
  const by = new Map<string, Read>();
  const seen = new Set<string>();
  const told = new Set<Address>();
  for (const k of await c.said.list(c.product, { is: ["saw"], payments: true })) {
    if (k.s.is !== "saw") continue;
    told.add(saidAt(c.product, k.seq));
    for (const { who, ...p } of [...(k.s.payments ?? [])].reverse()) {
      const mark = paymentMark(p.id, k.s.from);
      // Seen first, so an older reading never stands in for a latest one that's already counted.
      if (seen.has(mark)) continue;
      seen.add(mark);
      if (confirmed.has(mark) && p.state === "paid") continue;
      by.set(mark, { ...p, ...(who && people ? { who } : {}), from: k.s.from, at: saidAt(c.product, k.seq), read: k.day });
    }
  }
  return { open: [...by.values()], told };
};
