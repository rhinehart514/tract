// How a bet is going: one number everywhere, every count kept, the pace, and what happened.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createGtm } from "../src/app.ts";
import { checkpointsOf, checkpointWords, isAmount, momentsOf, nextCheckpoint, paceDetail, paceOf, paceWords, primaryOf, startOf, withHistory } from "../src/core/bet.ts";
import type { Bet } from "../src/core/types.ts";
import { why } from "../src/canvas/runner.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const bet = (over: Partial<Bet> = {}): Bet => ({ stage: "testing", says: "Agencies pay", test: { by: "2027-01-31", pass: "10 paying" }, primary: "", log: [{ on: "2027-01-01", stage: "testing", why: "" }], ...over });

describe("the bet's number", () => {
  it("is the same reading wherever it's read: exact label first, then one it contains", async () => {
    const rs = [{ label: "Visits" }, { label: "Sign-ups" }, { label: "Sign-ups per week" }];
    expect(primaryOf("sign-ups per week", rs)?.label).toBe("Sign-ups per week");
    expect(primaryOf("Paid sign-ups", rs)?.label).toBe("Sign-ups");
    expect(primaryOf("", rs)).toBeNull();
    expect(primaryOf("Revenue", rs)).toBeNull();
  });
});

describe("the count's history", () => {
  it("keeps one count per day and stamps each new call with the count it was made at", async () => {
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

  it("survives a save through the file, and a page's bet carries its line to the list", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-bet-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const gtm = await createGtm(await memoryStore());
    await gtm.truth.register(dir);
    await gtm.truth.setBet("strelva", bet({ count: { n: 1, on: "2027-01-02" } }));
    await gtm.truth.setBet("strelva", bet({ count: { n: 3, on: "2027-01-06" } }));
    await gtm.truth.setBet("strelva", { ...bet({ count: { n: 3, on: "2027-01-06" } }), stage: "scaling", log: [...bet().log, { on: "2027-01-07", stage: "scaling", why: "Passed" }] });
    const saved = (await gtm.truth.offer("strelva")).bet;
    expect(saved?.tally).toEqual([{ on: "2027-01-02", n: 1 }, { on: "2027-01-06", n: 3 }]);
    expect(saved?.log.at(-1)).toMatchObject({ stage: "scaling", n: 3 });
    expect((await gtm.truth.pages("strelva")).pages[0]?.bet).toMatchObject({ n: 3, of: 10, start: "2027-01-01", tally: saved?.tally });
    await gtm.close();
  });
});

describe("the pace", () => {
  const at = (n: number, today: string) => paceOf({ n, of: 10, start: "2027-01-01", by: "2027-01-31" }, today);
  it("is the chance of passing from the counts so far, and waits for enough evidence before judging", async () => {
    expect(at(1, "2027-01-02").verdict).toBe("early");
    // Under three counted, a week isn't up yet: still too early.
    expect(at(2, "2027-01-06")).toMatchObject({ verdict: "early", chance: null });
    expect(paceWords(at(2, "2027-01-06"))).toBe("Too early to tell: 5d in, 2 so far.");
    // 2 in 10 days, 8 more in 20: a straight line says 6; the chance says it's unlikely.
    const behind = at(2, "2027-01-11");
    expect(behind).toMatchObject({ verdict: "behind", projected: 6 });
    expect(behind.chance).toBeGreaterThan(0.15);
    expect(behind.chance).toBeLessThan(0.25);
    expect(paceWords(behind)).toMatch(/^About 1 in 5 chance of reaching 10 by Jan 31\. 2 so far, in 10d\.$/);
    expect(paceDetail(behind)).toMatch(/^Likely ends between \d+ and \d+\. Needs 2\.8 a week, getting 1\.4\.$/);
    // On a straight line exactly on pace: about even.
    expect(at(4, "2027-01-13")).toMatchObject({ verdict: "on-pace", projected: 10 });
    expect(at(6, "2027-01-11").verdict).toBe("ahead");
    expect(at(10, "2027-01-20")).toMatchObject({ verdict: "passed", chance: 1 });
    expect(at(3, "2027-02-02").verdict).toBe("over");
    expect(paceOf({ n: 3, of: null, start: "2027-01-01", by: "2027-01-31" }, "2027-01-10").verdict).toBe("unknown");
  });

  it("gives money no odds: amounts aren't counts", async () => {
    expect(isAmount({ pass: "$500 MRR" })).toBe(true);
    expect(isAmount({ pass: "10 paying", primary: "Revenue" })).toBe(true);
    expect(isAmount({ pass: "10 paying", primary: "Paying landlords" })).toBe(false);
    const p = paceOf({ n: 200, of: 500, start: "2027-01-01", by: "2027-01-31", amount: true }, "2027-01-11");
    expect(p).toMatchObject({ chance: null, verdict: "ahead", projected: 600 });
    expect(paceWords(p)).toBe("200 so far in 10d. At that rate, about 600 of 500 by Jan 31; amounts vary too much to give odds.");
  });

  it("starts again from the day a killed bet came back", async () => {
    expect(startOf({ log: [{ on: "2026-10-01", stage: "testing", why: "" }, { on: "2026-11-01", stage: "killed", why: "x" }, { on: "2026-12-01", stage: "testing", why: "Brought back." }], tally: [{ on: "2026-10-05", n: 1 }] })).toBe("2026-12-01");
    expect(startOf({ log: [], tally: [{ on: "2026-10-05", n: 1 }] })).toBe("2026-10-05");
    expect(startOf({ log: [], tally: [] })).toBeNull();
  });

  it("the portfolio says behind before the date, not only after it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-bet-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const gtm = await createGtm(await memoryStore());
    await gtm.truth.register(dir);
    await gtm.truth.setBet("strelva", bet({ count: { n: 1, on: "2027-01-05" } }));
    const row = (await gtm.portfolio("2027-01-15")).find((r) => r.product === "strelva");
    expect(row?.pace).toMatchObject({ verdict: "behind" });
    expect(row?.pace?.chance).toBeLessThan(0.1);
    expect(row?.pace?.says).toMatch(/chance of reaching 10 by Jan 31\. 1 so far, in 14d\.$/);
    expect(row?.due).toMatch(/^Only (less than )?1 in \d+ chance to pass: needs [\d.]+ a week, getting [\d.]+\. Change the plan or the bet\?$/);
    await gtm.close();
  });
});

describe("checkpoints", () => {
  const withChecks = bet({ checkpoints: [{ by: "2027-01-20", atLeast: 6 }, { by: "2027-01-10", atLeast: 3 }], tally: [{ on: "2027-01-05", n: 1 }, { on: "2027-01-12", n: 4 }] });
  it("reads each against the count on its day, oldest first", async () => {
    const all = checkpointsOf(withChecks, 4, "2027-01-15");
    expect(all).toEqual([
      { by: "2027-01-10", atLeast: 3, n: 1, state: "missed" },
      { by: "2027-01-20", atLeast: 6, n: null, state: "later" },
    ]);
    // A missed one waits on a call before the next one shows.
    expect(checkpointWords(nextCheckpoint(all) as never)).toBe("Missed the Jan 10 check: 1 of 3. Your rule says stop.");
  });

  it("counts a call after a missed one as the answer, and shows the next", async () => {
    const called = { ...withChecks, log: [...withChecks.log, { on: "2027-01-11", stage: "testing" as const, why: "Testing 14 more days." }] };
    const all = checkpointsOf(called, 4, "2027-01-15");
    expect(all[0]?.state).toBe("called");
    expect(checkpointWords(nextCheckpoint(all) as never)).toBe("Next check: at least 6 by Jan 20, or stop.");
  });

  it("uses today's count when nothing was counted day by day, and skips ones before the test began", async () => {
    const b = bet({ checkpoints: [{ by: "2026-12-01", atLeast: 9 }, { by: "2027-01-10", atLeast: 3 }] });
    expect(checkpointsOf(b, 5, "2027-01-15", [])).toEqual([{ by: "2027-01-10", atLeast: 3, n: 5, state: "met" }]);
    expect(checkpointsOf(bet(), 5, "2027-01-15")).toEqual([]);
  });

  it("saves in the file, loads from older files without them, and shows in the portfolio", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-bet-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const gtm = await createGtm(await memoryStore());
    await gtm.truth.register(dir);
    await gtm.truth.setBet("strelva", bet());
    expect((await gtm.truth.offer("strelva")).bet?.checkpoints).toBeUndefined();
    await gtm.truth.setBet("strelva", bet({ count: { n: 1, on: "2027-01-05" }, checkpoints: [{ by: "2027-01-10", atLeast: 3 }] }));
    expect((await gtm.truth.offer("strelva")).bet?.checkpoints).toEqual([{ by: "2027-01-10", atLeast: 3 }]);
    const row = (await gtm.portfolio("2027-01-15")).find((r) => r.product === "strelva");
    expect(row?.checkpoint).toMatchObject({ state: "missed", n: 1, atLeast: 3 });
    expect(row?.due).toBe("Missed the Jan 10 check: 1 of 3. Your rule says stop. Kill it, or say why it goes on?");
    await gtm.close();
  });
});

describe("what happened", () => {
  it("lists counts, calls and copy newest first, and names the copy that went out the week before a count rose", async () => {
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
  it("says why in words a person can act on, never just an exit code", async () => {
    expect(why("", "Invalid API key · Please run /login", 1)).toMatch(/^Claude Code isn't signed in/);
    // The harness's own wrapping goes, and a line that says what to run isn't given a second thing to run.
    expect(why("Claude Code process exited with code 1. stderr: Not logged in: no sign-in here. Run sign-in", "", "error")).toBe("Claude Code isn't signed in: Not logged in: no sign-in here. Run sign-in");
    expect(why("Error: rate limit exceeded (429)\n", "", 1)).toMatch(/^Claude is out of usage or busy/);
    expect(why("", "", 1)).toMatch(/exit 1\) without saying why\. Run `tract doctor`/);
    expect(why("something odd\n\n", "", 1)).toBe("something odd");
  });
});
