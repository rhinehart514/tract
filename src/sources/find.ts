// Find: run every lens's sources for a product. Every run is logged with exactly
// what it was fed (gtm/ version, play, source, query), so the Flow view can show
// where each signal came from.

import type { Gtm } from "../core/service.ts";
import type { Play, Truth } from "../core/types.ts";
import { SOURCES } from "./index.ts";

const STOP = new Set(
  "that this with from have your they their what when which about into over more than just like will would could should them then also only some most very each other these those were been being here there where while does doing done using used make made want need".split(" "),
);
const words = (s: string): string[] => (s.toLowerCase().match(/[a-z][a-z0-9+.-]{3,}/g) ?? []).filter((w) => !STOP.has(w));

// A rough first score from words alone: words from gtm.md and the play's trigger
// raise it, disqualifier words drop it hard. Agents re-score through the MCP.
export const scoreFit = (text: string, truth: Pick<Truth, "buyer" | "message" | "pillars" | "disqualifiers">, play: Pick<Play, "trigger">): number => {
  const hay = new Set(words(text));
  const want = new Set(words([truth.buyer, truth.message, ...truth.pillars, play.trigger].join(" ")));
  const avoid = new Set(words(truth.disqualifiers.join(" ")));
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

export const runFind = async (gtm: Gtm, product: string): Promise<FindResult> => {
  const t = gtm.truth(product);
  const result: FindResult = { added: 0, seen: 0, errors: [] };
  for (const play of t.plays) {
    for (const src of play.sources) {
      const label = `${src.type}: ${src.query}`;
      const source = SOURCES[src.type];
      if (!source) {
        result.errors.push(`${label}: no source plug-in called "${src.type}". Known: ${Object.keys(SOURCES).join(", ")}.`);
        continue;
      }
      try {
        const found = await source.fetch(src.query, { product, productName: t.name, play: play.id, rate: (text) => scoreFit(text, t, play) });
        const outputs: string[] = [];
        for (const sig of found) {
          const { signal, created } = gtm.addSignal(sig);
          result.seen += 1;
          if (created) {
            result.added += 1;
            outputs.push(`signal:${signal.id}`);
          }
        }
        gtm.logRun(product, "find", [`truth:${t.version}`, `play:${play.id}`, `source:${label}`], outputs);
      } catch (e) {
        result.errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  return result;
};
