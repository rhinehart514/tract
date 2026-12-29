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
// The latest reading of each, newest first, less the ones already counted. Ids are a tool's own, so two
// tools' payments are never taken for one; `confirmed` is the ids results carry.
export const paymentsRead = async (c: Ctx, confirmed: ReadonlySet<string>): Promise<Read[]> => {
  const people = allows(c.from.people, c.product);
  const by = new Map<string, Read>();
  for (const k of await c.said.list(c.product, { is: ["saw"], payments: true })) {
    if (k.s.is !== "saw") continue;
    for (const { who, ...p } of [...(k.s.payments ?? [])].reverse()) {
      if (by.has(p.id) || (confirmed.has(p.id) && p.state === "paid")) continue;
      by.set(p.id, { ...p, ...(who && people ? { who } : {}), from: k.s.from, at: saidAt(c.product, k.seq), read: k.day });
    }
  }
  return [...by.values()];
};
