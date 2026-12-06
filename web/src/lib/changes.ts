// Each change the server reports (GET /api/events), turned into the refetches that show it.
// Kept apart from the hook (useLiveEvents) so it runs without a browser.

import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { keys } from "./queries.ts";

export const Change = z.object({
  product: z.string().nullable(),
  kind: z.enum(["file", "requests", "signals", "offer", "products", "start"]),
  dir: z.string().optional(),
});
export type Change = z.infer<typeof Change>;

export const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// A change that lands while a save is in flight: the board is loaded again once the saves are
// done. Dropping it would let the save's answer, read before the change, stand on screen.
const waiting = new WeakMap<QueryClient, Set<string>>();
const afterSaves = (qc: QueryClient, product: string) => {
  const saving = () => qc.isMutating({ mutationKey: keys.save(product) }) > 0;
  if (!saving()) return void qc.invalidateQueries({ queryKey: keys.workspace(product) });
  if (waiting.get(qc)?.has(product)) return;
  const mine = waiting.get(qc) ?? new Set<string>();
  waiting.set(qc, mine.add(product));
  const off = qc.getMutationCache().subscribe(() => {
    if (saving()) return;
    off();
    mine.delete(product);
    void qc.invalidateQueries({ queryKey: keys.workspace(product) });
  });
};

export const apply = (qc: QueryClient, e: Change) => {
  if (e.kind === "start") {
    if (e.dir) void qc.invalidateQueries({ queryKey: keys.start(e.dir) });
    void qc.invalidateQueries({ queryKey: keys.repos });
    return;
  }
  // What waits on you, per product, sits on the tabs: every change can move it.
  void qc.invalidateQueries({ queryKey: keys.state });
  // The portfolio home ranks the same list across every product.
  void qc.invalidateQueries({ queryKey: keys.portfolio });
  if (e.kind === "products" || !e.product) {
    void qc.invalidateQueries({ queryKey: keys.repos });
    if (!e.product) return;
  }
  // The .tract file holds the offer too, and proposals and alerts change it.
  if (e.kind === "file" || e.kind === "offer" || e.kind === "products") void qc.invalidateQueries({ queryKey: keys.offer(e.product) });
  // The real things read the board, the facts and the copy.
  void qc.invalidateQueries({ queryKey: keys.things(e.product) });
  // A save in flight answers with the board itself; a load now could land under it, so it waits.
  afterSaves(qc, e.product);
};
