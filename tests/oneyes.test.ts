// Everyone worth answering is one yes, and each group of them can still be opened on its own (src/env/kinds.ts).

import { describe, expect, it } from "vitest";
import { findDecisions, type OpenFind } from "../src/core/decide.ts";
import type { GateItem } from "../src/core/types.ts";
import { oneYes, TO_ANSWER } from "../src/env/kinds.ts";

const find = (id: number, themes: string[] = []): OpenFind => ({ id, kind: "community", title: `Post ${id}`, evidence: `Where are they getting in? (${id})`, sourceName: "Bluesky", themes });
const other: GateItem = { id: "bet", kind: "bet", title: "Write the prediction", sub: "", ref: null };

describe("one yes for the replies", () => {
  it("asks once for every group and everyone alone, in the first one's place", () => {
    const finds = [find(1, ["entry-points"]), find(2, ["entry-points"]), find(3, ["came-back"]), find(4, ["came-back"]), find(5)];
    const { items } = findDecisions(finds, []);
    expect(items).toHaveLength(3);
    const got = oneYes([other, ...items]);
    expect(got.map((t) => t.id)).toEqual(["bet", TO_ANSWER]);
    expect(got[1]).toMatchObject({ title: "5 people said something you could answer", sub: "About entry points (2), came back (2).", ref: { signals: [1, 2, 3, 4, 5] } });
  });
  it("leaves what's drafted or being built, and one on its own, as they are", () => {
    const drafted = findDecisions([find(1, ["a"]), find(2, ["a"])], [{ asset: "reply-1", replies: [1, 2], approved: false }]).items;
    const building: GateItem = { id: "finds-b", kind: "find", title: "b", sub: "", ref: { signals: [3, 4], theme: "b", change: 7 } };
    const alone = findDecisions([find(5)], []).items;
    const all = [...drafted, building, ...alone];
    expect(oneYes(all)).toEqual(all);
  });
  it("does fifty at a time, and says so", () => {
    const { items } = findDecisions(Array.from({ length: 60 }, (_, i) => find(i + 1, [i % 2 ? "odd" : "even"])), []);
    const [t] = oneYes(items);
    expect(t?.ref?.signals).toHaveLength(50);
    expect(t?.sub).toContain("This does the first 50.");
    // Those it left are the next yes, though others in their group are drafted by now.
    const finds = Array.from({ length: 60 }, (_, i) => find(i + 1, [i % 2 ? "odd" : "even"]));
    const drafted = (t?.ref?.signals ?? []).map((id) => ({ asset: `reply-${id}`, replies: [id], approved: false }));
    const next = oneYes(findDecisions(finds, drafted).items);
    const left = next.find((x) => x.id === TO_ANSWER);
    expect(left?.title).toBe("10 people said something you could answer");
    expect([...(t?.ref?.signals ?? []), ...(left?.ref?.signals ?? [])].sort((a, b) => a - b)).toEqual(finds.map((f) => f.id));
    expect(next).toHaveLength(3);
  });
});
