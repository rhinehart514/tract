// Results come back on their own (core/live.ts): when copy went live, hourly reads for two days then
// daily, the race's call on home, which post or channel brought sign-ups, and progress on the bet.

import { describe, expect, it } from "vitest";
import { cadenceOf, compareChannels, DECIDE_AFTER_DAYS, HOUR_MS, keepCallOf, keepItem, liveSince, liveWords, newestLive, progressWords, readDue, taggedLinks, weekLine, whereItGoes } from "../src/core/live.ts";
import { compareArms, racesOf, roughly, visitsNeeded, type RaceView } from "../src/core/race.ts";
import { totalsOf, type Outcome, type OutcomeKind, type Totals } from "../src/core/outcomes.ts";
import { digestSummary } from "../src/digest.ts";
import type { Decision } from "../src/core/decide.ts";

const at = (iso: string) => Date.parse(iso);
const totals = (n: Partial<Record<OutcomeKind, number>>): Totals => totalsOf(Object.entries(n).map(([kind, value]) => ({ kind: kind as OutcomeKind, value, currency: null, observedAt: "2026-12-05" })));

describe("going live", () => {
  it("starts from the earliest word: It's live, a merged pull request, or a post marked as sent", () => {
    expect(liveSince({ delivered: null, pr: null }, null)).toBeNull();
    expect(liveSince({ delivered: null, pr: null }, { since: "2026-12-03T10:00:00.000Z" })).toBe("2026-12-03T10:00:00.000Z");
    expect(liveSince({ delivered: null, pr: { url: "u", branch: "b", base: "main", file: "f", hash: "h", on: "2026-12-01", state: "merged", ended: "2026-12-02T09:00:00Z" } }, { since: "2026-12-03T10:00:00.000Z" })).toBe("2026-12-02T09:00:00Z");
    // A pull request that's still open, or closed without merging, isn't live.
    expect(liveSince({ delivered: null, pr: { url: "u", branch: "b", base: "main", file: "f", hash: "h", on: "2026-12-01", state: "closed", ended: "2026-12-02" } })).toBeNull();
    expect(liveSince({ delivered: { via: "copied", on: "2026-12-04T08:00:00Z", hash: "h" }, pr: null })).toBe("2026-12-04T08:00:00Z");
  });

  it("says since when, in plain words", () => {
    const now = at("2026-12-08T15:00:00Z");
    expect(liveWords("2026-12-08T09:00:00Z", now)).toBe("Live since today");
    expect(liveWords("2026-12-07T09:00:00Z", now)).toBe("Live since yesterday");
    expect(liveWords("2026-12-06T09:00:00Z", now)).toBe("Live since Sunday");
    expect(liveWords("2026-11-20T09:00:00Z", now)).toBe("Live since Nov 20");
  });

  it("says where each piece goes, by the frame it's drawn in, and gives its links with the ref on", () => {
    expect(whereItGoes("hero", "hero-desktop")).toBe("The homepage");
    expect(whereItGoes("post", "x-post")).toBe("A post on X");
    expect(whereItGoes("email")).toBe("An email");
    expect(taggedLinks("Try it at https://strelva.com. Or pay: https://buy.stripe.com/abc", "hero-b")).toEqual(["https://strelva.com/?ref=hero-b", "https://buy.stripe.com/abc?ref=hero-b&client_reference_id=hero-b"]);
  });
});

describe("how often results are read", () => {
  const live = at("2026-12-06T12:00:00Z");
  it("reads every hour for the first 48 hours after anything goes live", () => {
    expect(cadenceOf(live, live + HOUR_MS)).toBe("hour");
    expect(cadenceOf(live, live + 47 * HOUR_MS)).toBe("hour");
    // An hour after the last read is due; twenty minutes isn't.
    expect(readDue("2026-12-06 13:00:00", at("2026-12-06T14:00:00Z"), live)).toBe(true);
    expect(readDue("2026-12-06 13:00:00", at("2026-12-06T13:20:00Z"), live)).toBe(false);
    // A tick that lands a minute early still reads.
    expect(readDue("2026-12-06 13:00:00", at("2026-12-06T13:59:00Z"), live)).toBe(true);
  });

  it("then once a day, and once a day when nothing is live", () => {
    expect(cadenceOf(live, live + 48 * HOUR_MS)).toBe("day");
    expect(cadenceOf(null, live)).toBe("day");
    expect(readDue("2026-12-08 13:00:00", at("2026-12-08T15:00:00Z"), live)).toBe(false);
    expect(readDue("2026-12-08 13:00:00", at("2026-12-09T13:00:00Z"), live)).toBe(true);
    expect(readDue("2026-12-06 13:00:00", at("2026-12-06T15:00:00Z"), null)).toBe(false);
    expect(readDue(null, live, null)).toBe(true);
  });

  it("takes the newest thing that went live", () => {
    expect(newestLive([null, "2026-12-01T00:00:00Z", "2026-12-06T12:00:00Z"])).toBe(live);
    expect(newestLive([])).toBeNull();
  });
});

describe("the call, when it's made", () => {
  const race = (a: [number, number], b: [number, number]): RaceView => {
    const c = compareArms([
      { arm: "A", n: a[0], of: a[1] },
      { arm: "B", n: b[0], of: b[1] },
    ]);
    return { race: "race-hero", name: "Hero", arms: c.arms.map((x) => ({ ...x, cards: [], copy: [], x: [0, 0] })), verdict: c.verdict, says: "", minSample: 100, trial: "visit", success: ["signup"], out: [] };
  };
  const live = "2026-12-01T09:00:00Z";

  it("asks to keep B once it's 95% likely the better one, with how many times the sign-ups", () => {
    const call = keepCallOf(race([12, 400], [25, 400]), live, at("2026-12-03T09:00:00Z"));
    expect(call?.why).toBe("leads");
    expect(call?.title).toBe("B got 2.1× the sign-ups per visit. Keep B?");
    expect(call?.sub).toMatch(/^9\d% likely the better one\. B 25 sign-ups from 400 visits, A 12 sign-ups from 400\.$/);
    expect(call && keepItem(call)).toMatchObject({ id: "keep-race-hero", kind: "keep", ref: { race: "race-hero", arm: "B" } });
  });

  it("waits while it's close, then asks after 14 days live, honest about what calling it would take", () => {
    const close = race([10, 200], [12, 200]);
    expect(keepCallOf(close, live, at("2026-12-10T09:00:00Z"))).toBeNull();
    const call = keepCallOf(close, live, at(live) + DECIDE_AFTER_DAYS * 86_400_000);
    expect(call?.why).toBe("time");
    expect(call?.title).toBe("14 days and no clear winner. Keep B?");
    expect(call?.sub).toContain("Calling it would take about 16,000 more visits.");
  });

  it("never asks before every version is live", () => {
    expect(keepCallOf(race([0, 400], [40, 400]), null, at("2026-12-30T00:00:00Z"))).toBeNull();
  });

  it("leads the morning summary, whatever else waits", () => {
    const d = (kind: Decision["kind"], title: string): Decision => ({ id: kind, kind, title, sub: "", ref: null, product: "strelva", name: "Strelva", score: 1 });
    const s = digestSummary([d("fact", "Is this true? “Free for 14 days”"), d("keep", "B got 2.1× the sign-ups per visit. Keep B?")]);
    expect(s?.message).toBe("2 things wait on you · Strelva: B got 2.1× the sign-ups per visit. Keep B?");
  });
});

describe("small traffic", () => {
  it("sizes what a headline race needs: 2% against 3% takes about 7,600 visits", () => {
    expect(visitsNeeded({ n: 0, of: 1 }, { n: 0, of: 1 })).toBeNull();
    // From a standing start (one visit each, at 2% and 3%).
    const need = visitsNeeded({ n: 0.02, of: 1 }, { n: 0.03, of: 1 });
    expect(roughly((need ?? 0) + 2)).toBe("7,600");
    expect(roughly(15_892)).toBe("16,000");
    expect(roughly(42)).toBe("40");
  });

  it("compares channels instead: which post or channel brought sign-ups, by ref", () => {
    const c = compareChannels(
      [
        { asset: "launch-x", title: "Launch on X", kind: "post", frame: "x-post", live: true },
        { asset: "launch-bsky", title: "Launch on Bluesky", kind: "post", frame: "bluesky-post", live: true },
        { asset: "welcome", title: "Welcome email", kind: "email", frame: "email-inbox", live: true },
        { asset: "draft", title: "Not out", kind: "post", frame: "x-post", live: false },
      ],
      { "launch-x": totals({ visit: 300, signup: 31 }), "launch-bsky": totals({ visit: 280, signup: 3 }), welcome: totals({ visit: 200, signup: 1 }) },
    );
    expect(c.rows.map((r) => [r.label, r.n, r.of])).toEqual([
      ["Posts on X", 31, 300],
      ["Posts on Bluesky", 3, 280],
      ["Email", 1, 200],
    ]);
    // A 10× gap shows up on a few hundred visits, where a headline's 20% never would.
    expect(c.leader).toBe("posts on x");
    expect(c.says).toMatch(/^Posts on X brought 31 sign-ups, 10× posts on bluesky's 3 · Posts on X ahead, 9\d%$/);
  });

  it("says when channels can't be called yet, and how far off", () => {
    const c = compareChannels(
      [
        { asset: "a", title: "A", kind: "post", frame: "x-post", live: true },
        { asset: "b", title: "B", kind: "email", frame: null, live: true },
      ],
      { a: totals({ visit: 30, signup: 2 }), b: totals({ visit: 25, signup: 1 }) },
    );
    expect(c.leader).toBeNull();
    expect(c.says).toMatch(/^Posts on X brought 2 sign-ups, 2\.0× email's 1 · too few visits to call: about [\d,]+ more needed$/);
  });

  it("works off the board's races the same way, by each arm's ref", () => {
    const board = {
      nodes: [
        { id: "h", kind: "copy" as const, label: "", copy: "hero", at: [0, 0] as [number, number], race: { race: "race-hero", arm: "A" as const, of: "h" } },
        { id: "h-b", kind: "copy" as const, label: "", copy: "hero-b", at: [500, 0] as [number, number], race: { race: "race-hero", arm: "B" as const, of: "h" } },
      ],
      frames: [{ id: "race-hero", label: "Hero: A / B", at: [-30, -80] as [number, number], size: [1000, 500] as [number, number] }],
    };
    const [r] = racesOf(board, { hero: totals({ visit: 400, signup: 12 }), "hero-b": totals({ visit: 400, signup: 25 }) });
    expect(r && keepCallOf(r, "2026-12-01T00:00:00Z", at("2026-12-02T00:00:00Z"))?.title).toBe("B got 2.1× the sign-ups per visit. Keep B?");
  });
});

describe("progress on the bet", () => {
  it("says how many products have results tied to their links", () => {
    expect(progressWords(1, 3)).toBe("1 of 3 products has results tied to its links");
    expect(progressWords(0, 3)).toBe("0 of 3 products have results tied to their links");
    expect(progressWords(2, 3)).toBe("2 of 3 products have results tied to their links");
  });

  it("says what came back this week, by ref, in one line", () => {
    const o = (kind: OutcomeKind, value: number, day: string, asset: string | null = "hero"): Pick<Outcome, "kind" | "value" | "currency" | "observedAt" | "asset"> => ({ kind, value, currency: null, observedAt: day, asset });
    const now = at("2026-12-08T12:00:00Z");
    expect(weekLine([o("visit", 31, "2026-12-07"), o("signup", 4, "2026-12-06"), o("visit", 900, "2026-11-20"), o("visit", 5, "2026-12-07", null)], now)).toBe("31 visits · 4 sign-ups this week");
    expect(weekLine([o("visit", 9, "2026-11-01")], now)).toBeNull();
  });
});
