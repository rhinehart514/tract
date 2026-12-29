// EVALS.md is the criteria: read from there, never copied here. A row with no check, or a check with
// no row, is an error, so an eval can't be dropped or invented quietly.

import { readFileSync } from "node:fs";

export interface Criterion {
  id: string;
  category: string;
  required: string;
}
// Each "## 01. Name": the rows of its table, then its killer (or fundamental) test.
export const criteria = (path = new URL("../EVALS.md", import.meta.url)): Criterion[] => {
  const parts = readFileSync(path, "utf8").split(/^## /m).filter((s) => /^\d\d\. /.test(s));
  if (parts.length !== 8) throw new Error(`EVALS.md has ${parts.length} numbered categories, not eight.`);
  return parts.flatMap((part) => {
    const category = (part.split("\n")[0] ?? "").slice(4).trim();
    const rows = part.split("\n").filter((l) => l.startsWith("|")).slice(2).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
    const [, kind, says] = /^\*\*(Killer|Fundamental) test:\*\* (.+)$/m.exec(part) ?? [];
    if (!rows.length || !kind || !says) throw new Error(`${category} in EVALS.md needs its table and its killer test.`);
    return [...rows.map(([id = "", required = ""]) => ({ id, category, required })), { id: `${kind} test: ${category}`, category, required: says }];
  });
};
// What each row has to have and no more, or null.
export const mismatch = (rows: Criterion[], checks: string[]): string | null => {
  const ids = rows.map((r) => r.id);
  const missing = ids.filter((i) => !checks.includes(i));
  const extra = checks.filter((c) => !ids.includes(c));
  return missing.length || extra.length || new Set(ids).size !== ids.length ? `EVALS.md and the checks don't match. No check: ${missing.join(", ") || "none"}. No row: ${extra.join(", ") || "none"}.` : null;
};
