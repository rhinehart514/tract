// What one product taught that might help another: views said about the others (`think`), the ones
// closest to this product, or to the job at hand, first. They stay views: nothing here says they hold.

import type { Gtm } from "../app.ts";
import type { Who } from "../protocol/types.ts";
import { allows, noAddresses, saidAt } from "./said.ts";

export interface Lesson {
  at: string;
  space: string;
  about: string;
  says: string;
  by: string;
  who: Who;
  day: string;
  // How many telling words it shares with this product, or the job.
  fit: number;
}
const MOST = 50;
const COMMON = new Set("about after again also because been before being could does doing each from have here into just like made make more most much need never only other over people product said same should some such than that their them then there these they thing this those through very want were what when where which while will with without work would your".split(" "));
// "landlords" and "landlord" are one word here.
export const words = (s: string): Set<string> => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.replace(/(ies|es|s)$/, "")));

export const lessonsFor = async (gtm: Gtm, product: string, job = "", reads: string[] | null = null): Promise<Lesson[]> => {
  const known = new Set((await gtm.truth.list()).map((p) => p.id));
  const all = (await gtm.statements.thoughts()).filter((k) => k.s.space !== product && known.has(k.s.space) && allows(reads, k.s.space));
  if (!all.length) return [];
  const o = await gtm.truth.offer(product).catch(() => null);
  const mine = words([job, o?.primaryPromise, o?.offer, ...(o?.audiences ?? []).map((a) => a.who), o?.bet?.says].filter(Boolean).join(" "));
  return all
    .flatMap((k): Lesson[] => (k.s.is === "think" ? [{ at: saidAt(k.s.space, k.seq), space: k.s.space, about: k.s.about, says: noAddresses(k.s.says), by: k.by.name, who: k.by, day: k.day, fit: [...words(k.s.says)].filter((w) => mine.has(w)).length }] : []))
    .sort((a, b) => b.fit - a.fit)
    .slice(0, MOST);
};
