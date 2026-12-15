// Checks said as things to do: copy that fails for the same reason is one thing, not ten. "10 first
// touches need the prediction" is one decision; the pill and the list count decisions, most cleared
// first, so the one that clears the most is on top.

import type { GtmCheck } from "./types.ts";

export interface CheckGroup {
  // The lone check's own id, or "cause:<why>" for several.
  id: string;
  title: string;
  level: "fail" | "warn";
  // Set when the checks share a cause, even a lone one, so its fix can be offered.
  cause: string | null;
  checks: GtmCheck[];
}

// "needs the prediction" said of several: "10 first touches need the prediction".
const causeTitle = (why: string, members: GtmCheck[]): string => {
  const n = members.length;
  const noun = members.every((c) => c.touch) ? "first touches" : "pieces of copy";
  return why.startsWith("needs ") ? `${n} ${noun} need ${why.slice(6)}` : `${n} ${noun}: ${why}`;
};

export const groupChecks = (checks: GtmCheck[]): CheckGroup[] => {
  const out: CheckGroup[] = [];
  const byCause = new Map<string, CheckGroup>();
  for (const c of checks) {
    const known = c.cause ? byCause.get(c.cause) : undefined;
    if (known) {
      known.checks.push(c);
      continue;
    }
    const g: CheckGroup = { id: c.id, title: c.title, level: c.level, cause: c.cause ?? null, checks: [c] };
    if (c.cause) byCause.set(c.cause, g);
    out.push(g);
  }
  for (const g of out) {
    if (g.checks.length < 2 || !g.cause) continue;
    g.id = `cause:${g.cause}`;
    g.title = causeTitle(g.cause, g.checks);
    g.level = g.checks.some((c) => c.level === "fail") ? "fail" : "warn";
  }
  // Most cleared first; otherwise the order the checks came in (the bet, copy, facts, links, numbers).
  return out.map((g, i) => ({ g, i })).sort((a, b) => b.g.checks.length - a.g.checks.length || a.i - b.i).map(({ g }) => g);
};
