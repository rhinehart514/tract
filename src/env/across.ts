// Every business together (docs/adr/0061): the same model of each, set side by side.

import { addDays } from "../core/dates.ts";
import { lineupOf, lineupWords, type Shares } from "../core/lineup.ts";
import { must } from "../core/must.ts";
import { addressOf } from "../protocol/client.ts";
import { modelIn } from "./business.ts";
import type { Ctx, Kind } from "./kinds.ts";
import { allows } from "./said.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const budgetOf = async (cs: Ctx[]): Promise<Shares> => {
  const gtm = must(cs[0]).gtm;
  const [t, by] = await Promise.all([gtm.budget.today(), gtm.budget.shares()]);
  const since = addDays((await must(cs[0]).happened()).today, -29);
  const spent30 = Object.fromEntries(await Promise.all(cs.map(async (c): Promise<[string, number]> => [c.product, Math.round(((await gtm.budget.spentOn(c.product, since)) + (await gtm.activity.cost(c.product, since))) * 100) / 100])));
  return { daily: t.daily, left: t.left, by: Object.fromEntries(Object.entries(by).filter(([p]) => cs.some((c) => c.product === p))), spent30 };
};
const sharedPeople = async (cs: Ctx[]): Promise<number> => {
  const own = cs.filter((c) => allows(c.from.people, c.product));
  const names = await Promise.all(own.map(async (c) => new Set((await c.gtm.relationships(c.product)).map((r) => (r.entity.email || r.entity.url || r.entity.name).toLowerCase()))));
  const seen = new Map<string, number>();
  for (const s of names) for (const n of s) seen.set(n, (seen.get(n) ?? 0) + 1);
  return [...seen.values()].filter((n) => n > 1).length;
};

export const LINEUP: Kind = {
  id: "lineup",
  one: "Side by side",
  many: "Every business side by side",
  says: "The same step across every business, where the next hour, dollar and agent would do most, what one learned that could fit another, and today's agent money.",
  asked: true,
  list: async () => [],
  across: async (cs) => {
    if (!cs.length) return [];
    // One that can't be read never takes the others with it.
    const tried = await Promise.allSettled(cs.map(modelIn));
    const got = tried.flatMap((t) => (t.status === "fulfilled" ? [t.value] : []));
    const unread = tried.flatMap((t, i) => (t.status === "rejected" ? [{ space: must(cs[i]).product, why: clip((t.reason as Error).message, 200) }] : []));
    if (!got.length) throw (tried[0] as PromiseRejectedResult).reason;
    const read = cs.filter((_, i) => must(tried[i]).status === "fulfilled");
    const l = lineupOf(got.map((g) => g.model), { parts: got.flatMap((g) => g.parts), shared: await sharedPeople(read), budget: await budgetOf(read), unread });
    return [{ at: addressOf("~", "lineup", "all"), kind: "lineup", name: "Side by side", says: clip(l.next[0]?.says ?? l.agents.says, 300), more: lineupWords(l), data: l as unknown as Record<string, unknown>, links: l.businesses.map((b) => ({ as: "business", to: addressOf(b.space, "business", "now"), name: b.name })) }];
  },
};

