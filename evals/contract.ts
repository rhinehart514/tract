// EVALS.md is the criteria: read from there, never copied here. A row with no check, or a check with
// no row, is an error, so an eval can't be dropped or invented quietly.

import { readFileSync } from "node:fs";

export interface Criterion {
  id: string;
  required: string;
  failure: string;
}
const rowsUnder = (md: string, heading: string): string[][] => {
  const part = md.split(/^## /m).find((s) => s.startsWith(heading));
  if (!part) throw new Error(`EVALS.md has no "${heading}".`);
  return part.split("\n").filter((l) => l.startsWith("|")).slice(2).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
};
export const criteria = (path = new URL("../EVALS.md", import.meta.url)): Criterion[] => {
  const md = readFileSync(path, "utf8");
  return [
    ...rowsUnder(md, "Product evals").map(([id = "", required = "", failure = ""]) => ({ id, required, failure })),
    ...rowsUnder(md, "Capability targets").map(([n = "", what = "", how = ""]) => ({ id: `Target: ${what}`, required: `${n} ${what.toLowerCase()}. ${how}.`, failure: "" })),
  ];
};
// What each row has to have and no more, or null.
export const mismatch = (rows: Criterion[], checks: string[]): string | null => {
  const ids = rows.map((r) => r.id);
  const missing = ids.filter((i) => !checks.includes(i));
  const extra = checks.filter((c) => !ids.includes(c));
  return missing.length || extra.length || new Set(ids).size !== ids.length ? `EVALS.md and the checks don't match. No check: ${missing.join(", ") || "none"}. No row: ${extra.join(", ") || "none"}.` : null;
};
