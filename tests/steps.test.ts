// The four steps a branch shows: which are done, which one is next, and what its copy needs.
import { describe, expect, it } from "vitest";
import { branchesOf, type Branch } from "../src/core/branches.ts";
import { copyByBranch, stepsOf } from "../src/core/steps.ts";

const base = branchesOf({ pages: [{ id: "land", name: "Landlords", cards: 0, bet: null, offer: { promise: "", price: "", offer: "", audiences: [], own: [] } }], open: "land", boards: {}, evidence: new Map(), relationships: [], copy: [], outcomes: [], merged: {}, today: "2026-12-22" })[0] as Branch;
const predicted: Branch = { ...base, prediction: { says: "They reply", pass: "3 replies", of: 3, counts: "reply", by: "2026-12-31" } };
const at = (b: Branch, copy: Parameters<typeof stepsOf>[1] = []) => {
  const { steps, now } = stepsOf(b, copy);
  return { now, done: steps.filter((s) => s.done).map((s) => s.id) };
};

describe("a branch's steps", () => {
  it("moves on as each is done, and a prediction comes first even when people were found", () => {
    expect(at({ ...base, people: 5 })).toEqual({ now: "predict", done: ["find"] });
    expect(at(predicted)).toEqual({ now: "find", done: ["predict"] });
    expect(at({ ...predicted, people: 5 })).toEqual({ now: "send", done: ["predict", "find"] });
    const live: Branch = { ...predicted, people: 5, since: "2026-12-22", status: "live" };
    expect(at(live)).toEqual({ now: "result", done: ["predict", "find", "send"] });
    // A draft that needs you comes before waiting on results; a call Tract would make comes before both.
    const draft = [{ id: "a", title: "A", state: "read" as const, note: "", words: "", replies: [], to: null, many: false }];
    expect(at(live, draft).now).toBe("send");
    // Said yes to, then stopped by a check: still on Send, never lost behind Result.
    expect(at(live, [{ id: "a", title: "A", state: "draft", note: "", words: "Which one bites?", replies: [4], to: null, many: false }]).now).toBe("send");
    expect(at({ ...live, recommend: { act: "kill", why: "" } }, draft).now).toBe("result");
    expect(at({ ...live, status: "killed" }).now).toBeNull();
  });

  it("sorts a branch's copy by what needs you, and copy with no branch is main's", () => {
    const a = (id: string, x: object) => ({ id, gtm: "b", title: id, suggested: null, approved: null, delivered: null, published: null, hash: "h", items: [], shown: { title: id, body: "Ours" }, replies: [], to: null, ...x });
    const out = copyByBranch(
      [{ level: "fail", asset: "red", detail: "A post: over 280 characters" }],
      [a("sent", { delivered: { via: "copied", on: "2026-12-20", hash: "h" } }), a("ready", { approved: { hash: "h", on: "2026-12-20" } }), a("red", {}), a("page", { published: { hash: "h", on: "2026-12-19" }, suggested: { title: "New", body: "x", why: "", by: "claude", at: "", stale: false } }), a("old", { gtm: null })],
      [{ id: "main" }, { id: "b" }],
    );
    expect(out.b?.map((c) => [c.id, c.state])).toEqual([["red", "fix"], ["page", "read"], ["ready", "ready"], ["sent", "sent"]]);
    expect(out.b?.[0]?.note).toBe("over 280 characters");
    // What waits for your yes shows the words you would say yes to, never the ones already out.
    expect(out.b?.[1]).toMatchObject({ title: "New", words: "x" });
    expect(out.main?.map((c) => c.id)).toEqual(["old"]);
  });
});
