// Claude's read on why each card matters, kept in the product's .tract file beside
// the board it explains.

import type { Bet, Brief } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { readDoc, updateDoc } from "../truth/files.ts";

export interface Board {
  // Claude's read on one card ("" is the whole product). A new one replaces the old.
  brief(product: string, nodeId: string, text: string, agent: string, next?: string): Promise<Brief>;
  // A person makes Claude's suggested next step their own.
  adopt(product: string, nodeId: string): Promise<void>;
  briefs(product: string): Promise<Record<string, Brief>>;
  // The bet of every branch that isn't open, by page id. The open one's is the offer's.
  bets(product: string): Promise<Record<string, Bet>>;
}

// `fileOf` finds a product's .tract file.
export const createBoard = (fileOf: (product: string) => Promise<string>): Board => ({
  async brief(product, nodeId, text, agent, next) {
    const d = updateDoc(await fileOf(product), (doc) => {
      const was = doc.briefs[nodeId];
      // Either half can come alone; the other half stays. An empty next clears the advice.
      const step = next === undefined ? was?.next : next.trim();
      // A new step from Claude waits for your yes; one you already took stays yours.
      const adopted = next === undefined ? was?.adopted : false;
      doc.briefs[nodeId] = { text: text.trim() || was?.text || "", ...(step ? { next: step, ...(adopted ? { adopted } : {}) } : {}), by: agent, at: new Date().toISOString() };
    });
    const b = d.briefs[nodeId];
    if (!b) throw new GtmError("The brief wasn't saved.", 500);
    return { nodeId, text: b.text, next: b.next, adopted: b.adopted, agent: b.by, at: b.at };
  },
  async adopt(product, nodeId) {
    updateDoc(await fileOf(product), (doc) => {
      const b = doc.briefs[nodeId];
      if (!b?.next) throw new GtmError("Claude hasn't suggested a next step here.", 404, "no_advice");
      b.adopted = true;
    });
  },
  briefs: async (product) => Object.fromEntries(Object.entries(readDoc(await fileOf(product)).briefs).map(([id, b]) => [id, { nodeId: id, text: b.text, next: b.next, adopted: b.adopted, agent: b.by, at: b.at }])),
  bets: async (product) => Object.fromEntries(readDoc(await fileOf(product)).pages.flatMap((p) => (p.bet ? [[p.id, { ...p.bet, test: p.bet.test ?? null }] as const] : []))),
});
