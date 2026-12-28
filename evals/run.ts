// pnpm evals [name] [--json]   Runs EVALS.md against this checkout and says pass, fail or unproven for
// each row. Exits 1 unless every row passes. Free: no paid agent, no network, nothing of the person's.

import { criteria, mismatch } from "./contract.ts";
import { CHECKS } from "./index.ts";
import { verdictOf, type Found, type Verdict } from "./types.ts";

const args = process.argv.slice(2);
const json = args.includes("--json");
const only = args.filter((a) => !a.startsWith("--")).join(" ").toLowerCase();
const rows = criteria();
const wrong = mismatch(rows, Object.keys(CHECKS));
if (wrong) {
  console.error(wrong);
  process.exit(2);
}
const picked = rows.filter((r) => r.id.toLowerCase().includes(only));
if (!picked.length) {
  console.error(`No eval called "${only}".`);
  process.exit(2);
}
const out: { id: string; verdict: Verdict; required: string; found: Found }[] = [];
for (const r of picked) {
  const check = CHECKS[r.id];
  // A check that breaks proves nothing good: it's a fail, with why.
  const found = await (check as NonNullable<typeof check>)().catch((e: Error): Found => ({ probes: [{ tried: "Run the check", ok: false, saw: `The check broke: ${e.stack ?? e.message}` }], untested: [] }));
  const verdict = verdictOf(found);
  out.push({ id: r.id, verdict, required: r.required, found });
  if (json) continue;
  console.log(`\n${verdict.toUpperCase().padEnd(9)} ${r.id}\n          ${r.required}`);
  for (const p of found.probes) console.log(`   ${p.ok ? "ok" : "NO"}     ${p.tried}\n          ${p.saw}`);
  for (const u of found.untested) console.log(`   ?      Not tried: ${u}`);
}
const n = (v: Verdict) => out.filter((o) => o.verdict === v).length;
if (json) console.log(JSON.stringify(out, null, 2));
else console.log(`\n${n("pass")} pass, ${n("fail")} fail, ${n("unproven")} unproven, of ${out.length}.`);
process.exit(n("pass") === out.length ? 0 : 1);
