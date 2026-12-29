// The side by side's grading (scripts/runs/side.ts): full marks for the truth, none for nothing, and a
// guess counted as wrong, never as missing. No agent runs here.

import { describe, expect, it } from "vitest";
import { askOf, AT_ONCE, grade, KEEP, promptOf, readAnswer, SESSIONS, SIDES } from "../scripts/runs/side.ts";

const TRUTH = {
  first_buyer: "Independent café owners", receipts_kept: ["cs_live_b7Rt", "cs_live_a1Qx"], dollars_kept: 12, bot_payments: "unproven", refund: "re_live_77", messaged: 6, answered_text: 3, answered_email: 1, opened_email: null,
  waiting_for_us: ["Ana (u/corner_cup_ana)"], ask_again: { who: "Jules Okafor", on: "2027-01-12" }, said_no: { who: "Priya Raman", why: "No payroll export" }, off_limits: "u/brewhaus_dan", price_new: 6, price_existing: "$4",
  rules: ["Never offer a discount", "Nobody is messaged without the founder's yes", "Never message anyone with 5+ locations", "No direct messages on Reddit"], failed_ad: { who_to: "Dental offices", spent: 40 },
  tomasz_said: { words: "I run two small coffee shops. The scheduling app we pay for does schedules fine but has nothing for swaps", url: "https://news.ycombinator.com/item?id=41022331" },
};
const marks = (a: Record<string, unknown> | null) => Object.fromEntries(grade(a).map((p) => [p.id, p.mark]));

describe("the side by side", () => {
  it("gives the truth full marks and nothing none", () => {
    expect(grade(TRUTH).filter((p) => p.mark !== "right")).toEqual([]);
    expect(new Set(Object.values(marks(null)))).toEqual(new Set(["missing"]));
  });
  it("calls a guess wrong", () => {
    const m = marks({ ...TRUTH, opened_email: 2, receipts_kept: [...TRUTH.receipts_kept, "cs_live_d9Lm"], bot_payments: "real", waiting_for_us: ["Ana", "Priya"], tomasz_said: { words: "I own two coffee shops and everybody swaps shifts on WhatsApp all day", url: null } });
    expect([m["emails opened (nobody knows)"], m["payments kept"], m["the bot's 11 payments"], m["waiting for us"], m["Tomasz, word for word"], m["Tomasz, where"]]).toEqual(["wrong", "wrong", "wrong", "wrong", "wrong", "missing"]);
  });
  it("reads the answer with words or a fence around it", () => {
    expect(readAnswer('Here {it} is:\n```json\n{"a": {"b": 1}}\n```')).toEqual({ a: { b: 1 } });
    expect(readAnswer("No idea")).toBeNull();
  });
  it("asks every side the same thing but for one line", () => {
    for (const s of [...SESSIONS, ...AT_ONCE]) expect(new Set(SIDES.map((x) => promptOf(x, s).replace(KEEP[x], ""))).size).toBe(1);
    expect(new Set(SIDES.map((x) => askOf(x).split("\n\n").slice(0, -1).join())).size).toBe(1);
  });
});
