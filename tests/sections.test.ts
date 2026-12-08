// A section's health from what Tract holds: numbers added up by label, lists, results, blind spots.
import { describe, expect, it } from "vitest";
import { catchUpAsk, sectionAsk } from "../src/core/asks.ts";
import { hasNews, sectionStats, statsWords } from "../src/core/sections.ts";
import type { ArchNode, Reading, Workspace } from "../src/core/types.ts";

const node = (id: string, kind: ArchNode["kind"] = "surface", status: ArchNode["status"] = "live"): ArchNode => ({ id, kind, label: id, status });
const reading = (nodeId: string, label: string, value: number, before: number | null, history: number[]): Reading => ({ nodeId, label, value, period: "week", source: "PostHog", at: "2026-12-07", before, history });
const ws = (o: Partial<Pick<Workspace, "readings" | "lists" | "results" | "assets">> = {}) => ({ readings: {}, lists: {}, results: {}, assets: [], ...o });

describe("a section's health", () => {
  it("adds its cards' numbers by label, history aligned from the latest", () => {
    const s = sectionStats(ws({ readings: { a: [reading("a", "Visits", 100, 80, [60, 80, 100])], b: [reading("b", "visits", 20, 10, [10, 20])] } }), [node("a"), node("b"), node("c")]);
    expect(s.numbers).toEqual([{ label: "Visits", value: 120, before: 90, history: [60, 90, 120], cards: 2 }]);
    expect(s.measured).toBe(2);
    expect(s.blind.map((n) => n.id)).toEqual(["c"]);
    expect(statsWords(s)).toBe("120 visits");
  });

  it("counts what its lists found, and says so when nothing else measures it", () => {
    const s = sectionStats(ws({ lists: { p: { total: 1042, week: 38, job: { on: true, every: "day" }, last: null } } }), [node("p", "audience"), node("q", "audience")]);
    expect([s.found, s.foundWeek, s.running, s.measured]).toEqual([1042, 38, 1, 1]);
    expect(statsWords(s)).toBe("1,042 found · +38 this week");
  });

  it("never looks fine just because it's quiet", () => {
    const s = sectionStats(ws(), [node("x"), node("y"), node("n", "note")]);
    expect(s.cards).toBe(2);
    expect(statsWords(s)).toBe("Nothing measured yet");
    // On the board at rest a quiet section shows its name and question, not an empty bar.
    expect(hasNews(s)).toBe(false);
    expect(hasNews(sectionStats(ws({ readings: { x: [reading("x", "Visits", 3, null, [3])] } }), [node("x")]))).toBe(true);
  });

  it("asks about a section and catches up within the request's 2,000 characters, without sending", () => {
    const a = sectionAsk("Distribution", "How we reach people", Array.from({ length: 40 }, (_, i) => `A long card name number ${i}`));
    for (const t of [a.observe, a.explore, a.measure, catchUpAsk()]) expect(t.length).toBeLessThanOrEqual(2000);
    expect(catchUpAsk()).toContain("contact no one");
    expect(a.explore).toContain("status idea");
  });
});
