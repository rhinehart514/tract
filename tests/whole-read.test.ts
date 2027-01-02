// What every agent reads at the start fits where its tool puts it (docs/adr/0069).

import { expect, it } from "vitest";
import { wholeWords, WHOLE_MOST, type Section } from "../src/core/whole.ts";
import { INSTRUCTIONS, LEAN } from "../src/mcp/server.ts";

it("keeps the server's words under what Claude Code cuts them at", () => {
  expect(`${INSTRUCTIONS}${LEAN}`.length).toBeLessThan(4096);
});
it("keeps every part of a big product, and says what each line rests on", () => {
  const s: Section[] = Array.from({ length: 10 }, (_, i) => ({ title: `PART ${i}`, room: 2000, rest: "look", lines: Array.from({ length: 40 }, (_x, n) => ({ rests: n % 2 ? "said" : "agent", says: `Line ${n} ${"word ".repeat(30)}` })) }));
  const text = wholeWords(s);
  expect(text.length).toBeLessThanOrEqual(WHOLE_MOST);
  for (let i = 0; i < 10; i++) expect(text).toContain(`PART ${i}`);
  expect(text).toMatch(/- said: Line 1/);
  expect(text).toMatch(/And \d+ more: look/);
});
