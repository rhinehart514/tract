// How a bet is going: one number everywhere, every count kept, the pace, and what happened.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createGtm } from "../src/app.ts";
import { momentsOf, paceOf, paceWords, primaryOf, startOf, withHistory } from "../src/core/bet.ts";
import type { Bet } from "../src/core/types.ts";
import { why } from "../src/canvas/runner.ts";
import { openDb } from "../src/shared/db.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const bet = (over: Partial<Bet> = {}): Bet => ({ stage: "testing", says: "Agencies pay", test: { by: "2027-01-31", pass: "10 paying" }, primary: "", log: [{ on: "2027-01-01", stage: "testing", why: "" }], ...over });

describe("the bet's number", () => {
  it("is the same reading wherever it's read: exact label first, then one it contains", () => {
    const rs = [{ label: "Visits" }, { label: "Sign-ups" }, { label: "Sign-ups per week" }];
    expect(primaryOf("sign-ups per week", rs)?.label).toBe("Sign-ups per week");
    expect(primaryOf("Paid sign-ups", rs)?.label).toBe("Sign-ups");
    expect(primaryOf("", rs)).toBeNull();
    expect(primaryOf("Revenue", rs)).toBeNull();
  });
});

describe("the count's history", () => {
  it("keeps one count per day and stamps each new call with the count it was made at", () => {
    let b = withHistory(null, bet({ count: { n: 1, on: "2027-01-03" } }));
    b = withHistory(b, { ...b, count: { n: 2, on: "2027-01-03" } });
    b = withHistory(b, { ...b, count: { n: 4, on: "2027-01-09" } });
    expect(b.tally).toEqual([{ on: "2027-01-03", n: 2 }, { on: "2027-01-09", n: 4 }]);
    // The client never sends tally or old n's: the server keeps them.
    const sent: Bet = { ...b, tally: undefined, log: [...b.log.map((e) => ({ on: e.on, stage: e.stage, why: e.why })), { on: "2027-01-10", stage: "killed", why: "Nobody paid" }] };
    const after = withHistory(b, sent);
    expect(after.tally).toHaveLength(2);
    expect(after.log.at(-1)).toMatchObject({ stage: "killed", n: 4 });
  });

  it("survives a save through the file, and a page's bet carries its line to the list", () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-bet-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const gtm = createGtm(openDb(":memory:"));
    gtm.truth.register(dir);
    gtm.truth.setBet("strelva", bet({ count: { n: 1, on: "2027-01-02" } }));
    gtm.truth.setBet("strelva", bet({ count: { n: 3, on: "2027-01-06" } }));
    gtm.truth.setBet("strelva", { ...bet({ count: { n: 3, on: "2027-01-06" } }), stage: "scaling", log: [...bet().log, { on: "2027-01-07", stage: "scaling", why: "Passed" }] });
    const saved = gtm.truth.offer("strelva").bet;
    expect(saved?.tally).toEqual([{ on: "2027-01-02", n: 1 }, { on: "2027-01-06", n: 3 }]);
    expect(saved?.log.at(-1)).toMatchObject({ stage: "scaling", n: 3 });
    expect(gtm.truth.pages("strelva").pages[0]?.bet).toMatchObject({ n: 3, of: 10, start: "2027-01-01", tally: saved?.tally });
  });
});

describe("the pace", () => {
  const at = (n: number, today: string) => paceOf({ n, of: 10, start: "2027-01-01", by: "2027-01-31" }, today);
  it("says behind, on pace or ahead from the rate so far, and waits a few days before judging", () => {
    expect(at(1, "2027-01-02").verdict).toBe("early");
    expect(at(2, "2027-01-11")).toMatchObject({ verdict: "behind", projected: 6 });
    expect(paceWords(at(2, "2027-01-11"))).toMatch(/^Behind: on pace for 6 of 10\. Needs 2\.8 a week, getting 1\.4\.$/);
    expect(at(4, "2027-01-13")).toMatchObject({ verdict: "on-pace", projected: 10 });
    expect(at(6, "2027-01-11").verdict).toBe("ahead");
    expect(at(10, "2027-01-20").verdict).toBe("passed");
    expect(at(3, "2027-02-02").verdict).toBe("over");
    expect(paceOf({ n: 3, of: null, start: "2027-01-01", by: "2027-01-31" }, "2027-01-10").verdict).toBe("unknown");
  });

  it("starts again from the day a killed bet came back", () => {
    expect(startOf({ log: [{ on: "2026-10-01", stage: "testing", why: "" }, { on: "2026-11-01", stage: "killed", why: "x" }, { on: "2026-12-01", stage: "testing", why: "Brought back." }], tally: [{ on: "2026-10-05", n: 1 }] })).toBe("2026-12-01");
    expect(startOf({ log: [], tally: [{ on: "2026-10-05", n: 1 }] })).toBe("2026-10-05");
    expect(startOf({ log: [], tally: [] })).toBeNull();
  });

  it("the portfolio says behind before the date, not only after it", () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-bet-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const gtm = createGtm(openDb(":memory:"));
    gtm.truth.register(dir);
    gtm.truth.setBet("strelva", bet({ count: { n: 1, on: "2027-01-05" } }));
    const row = gtm.portfolio("2027-01-15").find((r) => r.product === "strelva");
    expect(row?.pace).toMatchObject({ verdict: "behind" });
    expect(row?.due).toMatch(/^Behind pace: needs [\d.]+ a week, getting [\d.]+\. Change the plan or the bet\?$/);
  });
});

describe("what happened", () => {
  it("lists counts, calls and copy newest first, and names the copy that went out the week before a count rose", () => {
    const m = momentsOf(
      { log: [{ on: "2027-01-01", stage: "testing", why: "" }, { on: "2027-01-20", stage: "scaling", why: "Passed", n: 3 }], tally: [{ on: "2027-01-08", n: 1 }, { on: "2027-01-15", n: 3 }] },
      [
        { id: "post-1", title: "Launch post", kind: "post", published: { hash: "h", on: "2027-01-12", file: "x" } },
        { id: "old", title: "Old page", kind: "page", published: { hash: "h", on: "2026-06-01", file: "x" } },
      ],
    );
    expect(m.map((x) => x.kind)).toEqual(["call", "count", "published", "count", "call"]);
    expect(m[1]).toMatchObject({ kind: "count", n: 3, was: 1, after: ["Launch post"] });
    expect(m.some((x) => x.kind === "published" && x.title === "Old page")).toBe(false);
  });
});

describe("a failed agent run", () => {
  it("says why in words a person can act on, never just an exit code", () => {
    expect(why("", "Invalid API key · Please run /login", 1)).toMatch(/^Claude Code isn't signed in/);
    expect(why("Error: rate limit exceeded (429)\n", "", 1)).toMatch(/^Claude is out of usage or busy/);
    expect(why("", "", 1)).toMatch(/exit 1\) without saying why\. Run `tract doctor`/);
    expect(why("something odd\n\n", "", 1)).toBe("something odd");
  });
});
