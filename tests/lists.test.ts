// A card's list: its count from the finds pinned to it, its job's schedule, and what Claude is told.
import { describe, expect, it } from "vitest";
import { countShort, fillInstruction, fillPrefix, jobDue, listCounts, parseJob, stageOf } from "../src/core/lists.ts";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

describe("a card's list", () => {
  it("counts what's pinned, leaving out what was dropped, and what came this week", () => {
    const rows = [
      { status: "open" as const, createdAt: ago(1) },
      { status: "answered" as const, createdAt: ago(10) },
      { status: "dismissed" as const, createdAt: ago(2) },
    ];
    expect(listCounts(rows, NOW)).toEqual({ total: 2, week: 1 });
  });

  it("runs a job only when it's on and its period has passed since the last run, never over a run still going", () => {
    expect(jobDue(null, null, NOW)).toBe(false);
    expect(jobDue({ on: false, every: "day" }, null, NOW)).toBe(false);
    expect(jobDue({ on: true, every: "day" }, null, NOW)).toBe(true);
    expect(jobDue({ on: true, every: "day" }, { at: ago(0.5), status: "done", said: "" }, NOW)).toBe(false);
    expect(jobDue({ on: true, every: "day" }, { at: ago(1.1), status: "done", said: "" }, NOW)).toBe(true);
    expect(jobDue({ on: true, every: "week" }, { at: ago(3), status: "failed", said: "" }, NOW)).toBe(false);
    expect(jobDue({ on: true, every: "day" }, { at: ago(3), status: "running", said: "" }, NOW)).toBe(false);
  });

  it("reads the store's times as UTC, whatever the machine's zone", () => {
    expect(jobDue({ on: true, every: "day" }, { at: "2026-12-06 13:00:00", status: "done", said: "" }, NOW)).toBe(false);
    expect(jobDue({ on: true, every: "day" }, { at: "2026-12-06 11:00:00", status: "done", said: "" }, NOW)).toBe(true);
  });

  it("reads a stored switch, and a broken one as none", () => {
    expect(parseJob(`{"on":true,"every":"week"}`)).toEqual({ on: true, every: "week" });
    expect(parseJob("{nope")).toBeNull();
    expect(parseJob(null)).toBeNull();
  });

  it("tells Claude what belongs, to save by card with a link, and never to contact anyone", () => {
    const say = fillInstruction({ id: "events", label: "Events in Buffalo", find: "public events this month" }, 40);
    expect(say.startsWith(fillPrefix("events"))).toBe(true);
    expect(say).toContain("public events this month");
    expect(say).toContain(`card "events"`);
    expect(say).toContain("Never contact anyone");
  });

  it("says how far a step has come", () => {
    expect(stageOf({}, undefined, false)).toBe("sketch");
    expect(stageOf({}, { total: 3, week: 0, job: null, last: null }, false)).toBe("by hand");
    expect(stageOf({ find: "x" }, { total: 0, week: 0, job: { on: true, every: "day" }, last: null }, false)).toBe("running");
  });

  it("says a big count short", () => {
    expect(countShort(1042)).toBe("1,042");
    expect(countShort(12_400)).toBe("12.4k");
    expect(countShort(1_200_000)).toBe("1.2M");
  });
});
