// Find: run every play's source plug-ins for one product and record what came back.

import type { Offer, Play } from "../../core/types.ts";
import type { SignalInput } from "../signals.ts";
import { SOURCES } from "./index.ts";

const STOP = new Set(
  "that this with from have your they their what when which about into over more than just like will would could should them then also only some most very each other these those were been being here there where while does doing done using used make made want need".split(" "),
);
const words = (s: string): string[] => (s.toLowerCase().match(/[a-z][a-z0-9+.-]{3,}/g) ?? []).filter((w) => !STOP.has(w));

// A rough first score from words alone: the offer's language raises it, disqualifier
// words drop it hard. Agents re-score through the MCP with real judgment.
export const scoreFit = (text: string, offer: Pick<Offer, "audiences" | "primaryPromise" | "pillars" | "disqualifiers">, play: Pick<Play, "trigger">): number => {
  const hay = new Set(words(text));
  const want = new Set(words([...offer.audiences.map((a) => a.who), offer.primaryPromise, ...offer.pillars, play.trigger].join(" ")));
  const avoid = new Set(words(offer.disqualifiers.join(" ")));
  let hits = 0;
  for (const w of want) if (hay.has(w)) hits += 1;
  let bad = 0;
  for (const w of avoid) if (hay.has(w) && !want.has(w)) bad += 1;
  return Math.max(5, Math.min(95, 25 + hits * 9 - bad * 20));
};

export interface FindResult {
  added: number;
  seen: number;
  errors: string[];
}

export const runFind = async (
  offer: Offer,
  record: (s: SignalInput) => { id: number; created: boolean },
  logRun: (inputs: string[], outputs: string[]) => void,
): Promise<FindResult> => {
  const result: FindResult = { added: 0, seen: 0, errors: [] };
  for (const play of offer.plays) {
    for (const src of play.sources) {
      const label = `${src.type}: ${src.query}`;
      const source = SOURCES[src.type];
      if (!source) {
        result.errors.push(`${label}: no source plug-in "${src.type}". Known: ${Object.keys(SOURCES).join(", ")}.`);
        continue;
      }
      try {
        const found = await source.fetch(src.query, { product: offer.product, productName: offer.name, play: play.id, rate: (text) => scoreFit(text, offer, play) });
        const outputs: string[] = [];
        for (const sig of found) {
          const r = record(sig);
          result.seen += 1;
          if (r.created) {
            result.added += 1;
            outputs.push(`signal:${r.id}`);
          }
        }
        logRun([`truth:${offer.version}`, `play:${play.id}`, `source:${label}`], outputs);
      } catch (e) {
        result.errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  return result;
};
