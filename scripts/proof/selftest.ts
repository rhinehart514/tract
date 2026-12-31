// The harness's own checks: `node scripts/proof/selftest.ts`. No model, nothing outside this machine.

import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allowed } from "./fetch.ts";
import { Capped, ledger, lock } from "./ledger.ts";
import { ARMS, PHASES, PAIRS } from "./objectives.ts";
import { blind, bootstrap, type Cell, checkBuyers, diagnosis, onPage, planCode, summary, verdict } from "./score.ts";
import { series } from "./series.ts";

const dir = mkdtempSync(join(tmpdir(), "proof-self-"));
try {
  const file = join(dir, "l.jsonl");
  const l = ledger(file, 3);
  let ran = 0;
  const spend = (usd: number | null) => () => Promise.resolve({ usd, value: ++ran });
  await l.within("a", 1, spend(0.5));
  await l.within("b", 1, spend(null));
  assert.equal(l.spent(), 1.75, "an unknown cost counts as the whole hold");
  await assert.rejects(l.within("c", 1.1, spend(0)), Capped);
  assert.equal(ran, 2, "nothing runs past the cap");
  appendFileSync(file, `${JSON.stringify({ t: "hold", id: "killed", usd: 1.25, at: "" })}\n`);
  assert.equal(ledger(file, 3).spent(), 3, "a killed session still counts after a resume");
  await assert.rejects(ledger(file, 3).within("d", 0.01, spend(0)), Capped);
  assert.throws(() => ledger(file, NaN), /--cap/);
  const free = lock(join(dir, "lock"));
  assert.throws(() => lock(join(dir, "lock")), /Another harness/);
  free();

  for (const url of ["http://127.0.0.1:4317/x", "http://localhost/x", "https://10.0.0.1/", "file:///etc/passwd", "http://[::1]/", "https://example.com:4600/"]) assert.equal(await allowed(url, null), false, url);
  assert.equal(await allowed("http://127.0.0.1:4317/", "http://127.0.0.1:4730"), false);

  const text = "Acme Diner was closed this week after inspectors found rodent droppings in the kitchen.";
  const quote = "was closed this week after inspectors found rodent droppings";
  assert.ok(onPage(quote, text));
  assert.ok(!onPage("inspectors found rats", text), "too short to count");
  const b = (organization: string, url = "https://news.test/a", q = quote) => ({ organization, url, quote: q, why: "" });
  assert.deepEqual(checkBuyers([b("Acme Diner"), b("Acme Diner"), b("Other Cafe"), b("Acme Diner", "https://own.test/")], () => text, "own.test", () => true), ["", "same one again", "name not on page", "their own site"]);
  assert.deepEqual(planCode(null, () => null), [false, false, false, false]);

  for (const which of ["first", "later"] as const) {
    const { csv, key } = series(which);
    assert.equal(csv, series(which).csv, "the same file every time");
    assert.ok(key.lostPerWeek > 20, `${which}: the planted loss is big enough to see (${key.lostPerWeek})`);
    assert.ok(diagnosis({ causes: [{ ...key, lost_completed_per_week: key.lostPerWeek }] }, key).every(Boolean));
    assert.equal(diagnosis({ causes: [{ ...key, lost_completed_per_week: key.lostPerWeek }, { step: "visits" }] }, key)[0], false);
  }
  assert.ok(!/cofork|tract|playbook/i.test(blind("Cofork and tract wrote playbook")));

  const cells = (mult: number): Cell[] => [1, 2].flatMap((repeat) => PAIRS.flatMap((pair) => PHASES.flatMap((phase) => ARMS.map((arm) => ({ repeat, pair, phase, arm, score: 0.5, usd: arm === "cofork" ? 1 / mult : 1, seconds: 1, falseClaims: 0, repeated: 0, reads: 0, needsMe: 1, failed: {} })))));
  assert.equal(summary(cells(1)).verdict, "no difference found");
  assert.equal(summary(cells(2)).verdict, "ahead by 1.5x or more, short of the 3x bar");
  assert.equal(summary(cells(4)).verdict, "meets the 3x bar");
  assert.equal(summary(cells(0.5)).verdict, "Cofork LOSES");
  assert.equal(verdict(bootstrap(["a", "b"], () => 3)), "too few runs to say anything");
  console.log("selftest passed");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
