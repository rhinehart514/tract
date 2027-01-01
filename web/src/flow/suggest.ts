// What to try next, from the drawing itself. Each one is words the canvas already knows (said.ts), so
// pressing it happens at once, and one that would change nothing is never offered. Pure.

import { dollars, writeFlow, type Flow } from "../../../src/core/flow.ts";
import { said } from "./said.ts";

const nextPrice = (n: number): number => (n < 20 ? n + 10 : n < 100 ? n + 30 : Math.round((n * 1.5) / 10) * 10);
export const suggestions = (f: Flow): string[] => {
  if (!f.boxes.length) return [];
  const prices = f.boxes.filter((b) => b.kind === "price");
  const [one, two] = prices;
  const now = writeFlow(f);
  return [
    ...(one && !two && one.val ? [`Test ${dollars(one.val)} against ${dollars(nextPrice(one.val))}`] : []),
    ...(one ? [] : ["Charge $49 a month"]),
    "Follow up with whoever goes quiet",
    "Find more every Monday",
    "Ask me before anything is sent",
  ].filter((words) => {
    const s = said(words, f);
    return s && "flow" in s && writeFlow(s.flow) !== now;
  });
};
