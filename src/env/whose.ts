// Everybody whose words were kept in a product, each once (src/core/whose.ts): finds, words read and
// things that happened, wherever they were said. Worked out on read, so nothing kept is ever merged away.

import type { Gtm } from "../app.ts";
import { someonesOf, type Saying, type Someone } from "../core/whose.ts";
import { addressOf } from "../protocol/client.ts";
import { oneLine, plainText } from "../protocol/words.ts";
import { ANNOUNCER } from "./growth.ts";
import { saidAt, type Kept } from "./said.ts";

const FOUND = new Set(["person", "inbound", "community"]);
export const sayingIn = (product: string, k: Kept): Saying | null => {
  if (k.s.is !== "saw" || k.key === ANNOUNCER.key) return null;
  const { words: w, event: e, from } = k.s;
  if (w?.who) return { at: saidAt(product, k.seq), who: oneLine(w.who), url: w.url, from: oneLine(from), words: plainText(w.text), note: oneLine(w.note ?? ""), day: k.day, entity: null };
  if (e?.who) return { at: saidAt(product, k.seq), who: oneLine(e.who), url: e.url ?? null, from: oneLine(from), words: plainText(typeof e.facts?.said === "string" ? e.facts.said : e.says), note: "", day: e.day ?? k.day, entity: null };
  return null;
};
export const someonesIn = async (gtm: Gtm, product: string): Promise<Someone[]> => {
  const [said, finds, entities] = await Promise.all([gtm.statements.list(product, { is: ["saw"], named: true }), gtm.signal.signals({ product, newest: 20_000 }), gtm.signal.entities()]);
  const names = new Map(entities.filter((e) => e.kind === "person" || e.kind === "company").map((e) => [e.id, e.name]));
  const found = finds.filter((f) => FOUND.has(f.kind) && f.status !== "dismissed").flatMap((f): Saying[] => {
    const who = f.entityId === null ? undefined : names.get(f.entityId);
    return who ? [{ at: addressOf(product, "signal", `find-${f.id}`), who: oneLine(who), url: f.sourceUrl, from: oneLine(f.sourceName), words: plainText(f.evidence || f.title), note: "", day: f.observedAt.slice(0, 10), entity: f.entityId }] : [];
  });
  return someonesOf([...found.reverse(), ...[...said].reverse().flatMap((k) => sayingIn(product, k) ?? [])]);
};
// Somebody the store has no row for is known by the first thing kept about them.
export const idOf = (p: Someone): string => (p.entity === null ? `said-${p.all[0]?.at.split("/").at(-1) ?? ""}` : String(p.entity));
