// A business with nothing drawn, only what's said and counted, for tests that start from that.

import { modelOf, type BusinessFacts, type Model } from "../src/core/operating.ts";
import type { PathFacts } from "../src/core/path.ts";

export const barePath = (today: string, over: Partial<PathFacts> = {}): PathFacts => ({ today, words: { offer: "", price: "", promise: "", audiences: [], claims: [] }, cards: [], series: [], results: [], reach: null, fell: [], acting: {}, sets: [], aims: [], assumptions: [], tests: [], ...over });
export const bareFacts = (space: string, name: string, path: PathFacts): BusinessFacts => ({
  space, name, today: path.today, unit: "$",
  sells: { promise: path.words.promise, offer: path.words.offer, price: path.words.price, who: path.words.audiences.map((who, i) => ({ id: `who${i}`, who })) },
  ways: [], loops: [], took: [], said: [], tries: [], rules: [], agents: 0, aDay: 5, changes: [], path,
});
export const bare = (space: string, name: string, path: PathFacts): Model => modelOf(bareFacts(space, name, path));
