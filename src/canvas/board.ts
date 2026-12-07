// Claude's read on why each card matters, kept in the product's .tract file beside
// the board it explains.

import type { Brief, Move } from "../core/types.ts";
import { GtmError } from "../shared/errors.ts";
import { readDoc, updateDoc } from "../truth/files.ts";

export interface Board {
  // Claude's read on one card ("" is the whole product). A new one replaces the old. `moves` (up to
  // three, best first) replaces the card's moves; the first becomes its next step.
  brief(product: string, nodeId: string, text: string, agent: string, next?: string, moves?: Move[]): Promise<Brief>;
  // A person makes Claude's suggested next step their own.
  adopt(product: string, nodeId: string): Promise<void>;
  // Takes one of a card's moves off it (done, or set aside) and returns it. The next one up becomes
  // the card's next step.
  takeMove(product: string, nodeId: string, at: number): Promise<Move>;
  briefs(product: string): Promise<Record<string, Brief>>;
}

type Stored = { text: string; next?: string; adopted?: boolean; moves?: Move[]; by: string; at: string };
// A brief from before moves shows its next step as its one move.
const view = (nodeId: string, b: Stored): Brief => ({ nodeId, text: b.text, next: b.next, adopted: b.adopted, ...(b.moves ? { moves: b.moves } : b.next ? { moves: [{ text: b.next }] } : {}), agent: b.by, at: b.at });

// `fileOf` finds a product's .tract file.
export const createBoard = (fileOf: (product: string) => Promise<string>): Board => ({
  async brief(product, nodeId, text, agent, next, moves) {
    const given = moves?.map((m) => ({ text: m.text.trim(), ...(m.why?.trim() ? { why: m.why.trim() } : {}) })).filter((m) => m.text).slice(0, 3);
    // Moves given without a next step: the best move is the next step. An empty list clears both.
    const said = next ?? (given ? (given[0]?.text ?? "") : undefined);
    const d = updateDoc(await fileOf(product), (doc) => {
      const was = doc.briefs[nodeId];
      // Either half can come alone; the other half stays. An empty next clears the advice.
      const step = said === undefined ? was?.next : said.trim();
      // A new step from Claude waits for your yes; one you already took stays yours.
      const adopted = said === undefined ? was?.adopted : false;
      const kept = given ?? was?.moves;
      doc.briefs[nodeId] = { text: (text ?? "").trim() || was?.text || "", ...(step ? { next: step, ...(adopted ? { adopted } : {}) } : {}), ...(kept ? { moves: kept } : {}), by: agent, at: new Date().toISOString() };
    });
    const b = d.briefs[nodeId];
    if (!b) throw new GtmError("The brief wasn't saved.", 500);
    return view(nodeId, b);
  },
  async adopt(product, nodeId) {
    updateDoc(await fileOf(product), (doc) => {
      const b = doc.briefs[nodeId];
      if (!b?.next) throw new GtmError("Claude hasn't suggested a next step here.", 404, "no_advice");
      b.adopted = true;
    });
  },
  async takeMove(product, nodeId, at) {
    let took: Move | undefined;
    updateDoc(await fileOf(product), (doc) => {
      const b = doc.briefs[nodeId];
      // A brief from before moves has only its next step: that's its one move.
      if (b && !b.moves && b.next) b.moves = [{ text: b.next }];
      took = b?.moves?.[at];
      if (!b?.moves || !took) throw new GtmError("That move isn't on the card any more.", 404, "no_move");
      b.moves = b.moves.filter((_, i) => i !== at);
      const first = b.moves[0]?.text;
      if (first) b.next = first;
      else delete b.next;
      delete b.adopted;
    });
    if (!took) throw new GtmError("That move isn't on the card any more.", 404, "no_move");
    return took;
  },
  briefs: async (product) => Object.fromEntries(Object.entries(readDoc(await fileOf(product)).briefs).map(([id, b]) => [id, view(id, b)])),
});
