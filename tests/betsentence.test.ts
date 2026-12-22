// The bet as one sentence: written in the founder's own verb and casing, read back the same way,
// and a half-written one stays a draft the home keeps offering to finish.

import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createGtm } from "../src/app.ts";
import { betMissing, betSays, betWritten, midSentence, passShown, passStored, readBet } from "../src/core/betsentence.ts";
import { bindingFromWords } from "../src/core/binding.ts";
import { groupDecisions, rankDecisions } from "../src/core/decide.ts";
import type { Bet } from "../src/core/types.ts";
import { memoryStore } from "../src/shared/store.ts";

const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
const bet = (says: string, pass = "", by = ""): Bet => ({ stage: "testing", says, test: pass || by ? { by, pass } : null, primary: "", log: [] });

describe("the bet sentence", () => {
  it("needs who, the verb and what before it's the bet's words", () => {
    expect(betSays("Indie devs with a VPS", "pay", "")).toBeNull();
    expect(betSays("", "pay", "$5 a month")).toBeNull();
    expect(betSays("agency owners", "pay", "$49/mo for owner approval")).toBe("Agency owners pay $49/mo for owner approval");
  });

  it("takes the founder's own verb, so a free product never has to say pay", () => {
    const says = betSays("indie devs with a VPS", "install", "Canalside") as string;
    expect(says).toBe("Indie devs with a VPS install Canalside");
    const pass = passStored("50", "install");
    expect(pass).toBe("50 installs");
    // Its stop rule reads as a count Tract knows: installs.
    expect(bindingFromWords({ primary: "", test: { by: "", pass } })?.what).toEqual({ kinds: ["install"] });
    expect(readBet(bet(says, pass))).toEqual({ who: "indie devs with a VPS", verb: "install", what: "Canalside", pass: "50" });
    // "50 devs" keeps the person's words and still says what they do.
    expect(passStored("50 devs", "star")).toBe("50 devs who star");
    expect(passShown("50 devs who star", "star")).toBe("50 devs");
    expect(readBet(bet("Self-hosters star the repo", "50 devs who star"))?.verb).toBe("star");
    // A typed "will" isn't doubled.
    expect(betSays("Parents", "will sign up", "for the beta")).toBe("Parents sign up for the beta");
  });

  it("reads a paying bet back as before", () => {
    expect(readBet(bet("Agencies pay $39/mo to approve changes", "10 paying agencies"))).toEqual({ who: "agencies", verb: "pay", what: "$39/mo to approve changes", pass: "10 agencies" });
    expect(passStored("10 agencies", "pay")).toBe("10 paying agencies");
    // A one-line bet that doesn't read as who-verb-what keeps its one blank.
    expect(readBet(bet("Weekly visitors double by March", "200 weekly visitors"))).toBeNull();
    // A new bet starts from the verb its count names.
    expect(readBet({ ...bet("", "30 sign-ups"), says: "" })?.verb).toBe("sign up");
  });

  it("keeps names as the person wrote them", () => {
    expect(midSentence("Agencies")).toBe("agencies");
    expect(midSentence("Buffalo-area parents")).toBe("Buffalo-area parents");
    expect(midSentence("New York founders")).toBe("New York founders");
    expect(midSentence("VPS owners")).toBe("VPS owners");
    expect(betSays("iOS developers", "pay", "$3")).toBe("iOS developers pay $3");
    expect(readBet(bet("Buffalo-area parents with kids in public school pay $4 a month", "50 paying"))?.who).toBe("Buffalo-area parents with kids in public school");
  });

  it("is written only with words, a stop rule and a date", () => {
    expect(betWritten(bet("Agencies pay $39"))).toBe(false);
    expect(betMissing(bet("Agencies pay $39"))).toBe("the stop rule and its date");
    expect(betMissing(bet("Agencies pay $39", "10 paying"))).toBe("the date you'll decide by");
    expect(betWritten(bet("Agencies pay $39", "10 paying", "2027-03-01"))).toBe(true);
  });
});

describe("a half-written bet", () => {
  it("stays a decision on the home: Finish the prediction, until the stop rule and date are in", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-betdraft-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const gtm = await createGtm(await memoryStore());
    await gtm.truth.register(dir);
    await gtm.truth.setBet("strelva", bet("Buffalo-area parents pay $4 a month"));
    const items = await gtm.waiting("strelva", "2027-01-15");
    expect(items.find((t) => t.id === "bet")).toMatchObject({ kind: "bet", title: "Finish the prediction", sub: "Add the stop rule and its date." });
    const row = (await gtm.portfolio("2027-01-15")).find((r) => r.product === "strelva");
    expect(row?.due).toBe("Finish the prediction");
    await gtm.truth.setBet("strelva", bet("Buffalo-area parents pay $4 a month", "50 paying", "2027-03-01"));
    expect((await gtm.waiting("strelva", "2027-01-15")).some((t) => t.id === "bet")).toBe(false);
    await gtm.close();
  });

  it("groups apart from products with no bet at all", () => {
    const d = (product: string, title: string) => ({ product, name: product, daysLeft: null, items: [{ id: "bet", kind: "bet" as const, title, sub: "", ref: null }] });
    const groups = groupDecisions(rankDecisions([d("a", "Finish the prediction"), d("b", "Finish the prediction"), d("c", "Write the prediction"), d("e", "Write the prediction")]));
    expect(groups.map((g) => g.title).sort()).toEqual(["2 predictions to write", "2 predictions with no stop rule or date yet"]);
  });
});

describe("the chance once results count the bet", () => {
  it("reads the test's start from what came back, never 'count once'", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-betchance-"));
    cpSync(EXAMPLE, dir, { recursive: true });
    const gtm = await createGtm(await memoryStore());
    await gtm.truth.register(dir);
    await gtm.truth.setBet("strelva", { stage: "testing", says: "Agencies pay $49/mo", test: { by: "2027-03-01", pass: "10 paying" }, primary: "", log: [] });
    for (const on of ["2026-11-02", "2026-11-09"]) await gtm.recordOutcome({ product: "strelva", ref: "launch-post", kind: "payment", value: 49, currency: "USD", observedAt: on, source: "you", createdBy: "person" });
    const row = (await gtm.portfolio("2026-11-20")).find((r) => r.product === "strelva");
    expect(row?.counted?.n).toBe(2);
    expect(row?.pace?.says).not.toMatch(/Count once/);
    await gtm.close();
  });
});
