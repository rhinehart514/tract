// Each change the server reports (GET /api/events), turned into the refetches that show it.
// Kept apart from the hook (useLiveEvents) so it runs without a browser.

import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
// Relative, not @core: tests run this file outside the web build.
import { withProduct, type Decision, type DecisionSource } from "../../../src/core/decide.ts";
import type { PortfolioRow, ProductSummary, State } from "../../../src/core/types.ts";
import { keys } from "./queries.ts";

// How one product's row is read (api.portfolioRow in the app; tests pass their own).
export type ReadRow = (product: string) => Promise<{ row: PortfolioRow | null; source: DecisionSource | null; summary: ProductSummary }>;
type Home = { products: PortfolioRow[]; decisions: Decision[] };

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

// One product changed: read only its row, its decisions and its menu line, and put them in place on
// the home and in the menu. Every other product stays as it was, so a change costs one product's
// read, not the whole portfolio's. A burst of changes to one product is one read, plus one after.
const reading = new WeakMap<QueryClient, Map<string, boolean>>();
export const refreshProduct = (qc: QueryClient, product: string, readRow: ReadRow): void => {
  // An open People list follows along (an ask being built, its replies drafted); a closed one waits.
  void qc.invalidateQueries({ queryKey: keys.people(product) });
  const mine = reading.get(qc) ?? new Map<string, boolean>();
  reading.set(qc, mine);
  if (mine.has(product)) return void mine.set(product, true);
  mine.set(product, false);
  const read = (): void => {
    readRow(product)
      .then(({ row, source, summary }) => {
        const home = qc.getQueryData<Home>(keys.portfolio);
        // A product the home hasn't seen yet: read it all once.
        if (home && row && !home.products.some((r) => r.product === product)) void qc.invalidateQueries({ queryKey: keys.portfolio });
        else if (home) qc.setQueryData<Home>(keys.portfolio, { ...home, ...withProduct(home, product, row, source) });
        const state = qc.getQueryData<State>(keys.state);
        if (state) qc.setQueryData<State>(keys.state, { ...state, products: state.products.map((p) => (p.id === product ? summary : p)) });
      })
      .catch(() => {
        void qc.invalidateQueries({ queryKey: keys.state });
        void qc.invalidateQueries({ queryKey: keys.portfolio });
      })
      .finally(() => {
        if (mine.get(product)) {
          mine.set(product, false);
          read();
        } else mine.delete(product);
      });
  };
  read();
};

// `readRow`: without it (tests), the home and the menu are read again whole.
export const apply = (qc: QueryClient, e: Change, readRow?: ReadRow) => {
  if (e.kind === "start") {
    if (e.dir) void qc.invalidateQueries({ queryKey: keys.start(e.dir) });
    void qc.invalidateQueries({ queryKey: keys.repos });
    return;
  }
  if (e.kind === "products" || !e.product) {
    // Products came or went: the menu and the home are read again whole.
    void qc.invalidateQueries({ queryKey: keys.state });
    void qc.invalidateQueries({ queryKey: keys.portfolio });
    void qc.invalidateQueries({ queryKey: keys.repos });
    if (!e.product) return;
  } else if (readRow) refreshProduct(qc, e.product, readRow);
  else {
    void qc.invalidateQueries({ queryKey: keys.state });
    void qc.invalidateQueries({ queryKey: keys.portfolio });
  }
  // The .tract file holds the offer too, and proposals and alerts change it.
  if (e.kind === "file" || e.kind === "offer" || e.kind === "products") void qc.invalidateQueries({ queryKey: keys.offer(e.product) });
  // The real things read the board, the facts and the copy.
  void qc.invalidateQueries({ queryKey: keys.things(e.product) });
  // A find pinned to a card, or a run that filled one: that card's open list reads again.
  if (e.kind === "signals" || e.kind === "requests") void qc.invalidateQueries({ queryKey: ["list", e.product] });
  // A save in flight answers with the board itself; a load now could land under it, so it waits.
  afterSaves(qc, e.product);
};
