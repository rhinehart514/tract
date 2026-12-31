// What Tract does itself when it's asked plainly (web/src/work/here.ts), each said several ways, and
// what it leaves for an agent.

import { describe, expect, it } from "vitest";
import { arrange, type Surface, type Workspace } from "../src/core/workspace.ts";
import { doIn, plainly, type Do, type Here } from "../web/src/work/here.ts";
import { tryOf } from "../web/src/work/surfaces/Model.data.ts";

const surfaces: Surface[] = [
  { id: "takes", shows: "model", name: "What it takes", model: { months: 1, inputs: [
    { id: "offices", name: "Offices asked a month", value: 20 }, { id: "join", name: "Join, of every 100", value: 12, unit: "%" }, { id: "price", name: "Price of a cake", value: 42, min: 25, max: 70, unit: "$" },
    { id: "leave", name: "Leave each month", value: 4, unit: "%" }, { id: "make", name: "Costs to make one", value: 14, min: 8, unit: "$" },
  ], outputs: [{ id: "left", name: "Left", is: "offices * join / 100 * (price - make)" }] } },
  { id: "ways", shows: "canvas", name: "Ways to get there" },
  { id: "rivals", shows: "compare", name: "Who else does it" },
  { id: "plan", shows: "document", name: "Plan", text: "# Plan\n\n- [ ] Ask the stall" },
  { id: "decide", shows: "list", name: "Waiting on you", look: { kind: "waiting" } },
];
const h: Here = {
  surfaces, active: "rivals", businesses: [{ at: "demo-books", name: "Demo Books" }, { at: "demo-bikes", name: "Demo Bikes" }],
  working: [{ at: "b/work/1", name: "Write the note to offices", by: "Claude Code", can: ["pause", "stop"] }, { at: "b/work/2", name: "Price the supermarkets", by: "Codex", can: ["resume-run", "stop"] }],
};
const w: Workspace = { id: "main", name: "W", goal: "", away: false, from: null, n: 1, surfaces };
const after = (d: Do | undefined): Workspace => arrange(w, d?.ops ?? []).workspace;
const tries = (said: string) => ((s) => (s?.model ? tryOf(s.model) : null))(after(doIn(said, h)[0]).surfaces[0]);

describe("a number, said", () => {
  const same = (ways: string[], to: Record<string, number>) => {
    for (const said of ways) expect([said, tries(said)]).toEqual([said, to]);
  };
  it("is moved to what was said", () => {
    same(["set the price of a cake to 55", "what if we charged 55", "What if we charge $55?", "price 55", "make the price $55", "change price from 42 to 55", "can you try a price of 55", "what if the price was 55"], { price: 55 });
    same(["what if 20% join", "join to 20", "set join to 20%", "suppose 20 percent join", "what if 20 of every 100 join"], { join: 20 });
  });
  it("is moved by what was said", () => {
    same(["raise the price by 10%", "increase price by 10%", "bump the price 10% more", "what if the price was 10% higher", "put the price up by 10%"], { price: 46.2 });
    same(["lower the price by $5", "what if we charged $5 less", "drop the price by 5", "cut the price by $5", "reduce the price by 5"], { price: 37 });
    same(["what if twice as many offices", "double the offices", "what if we asked 2x offices"], { offices: 40 });
    same(["what if nobody leaves", "what if no one cancels"], { leave: 0 });
  });
  it("is left alone when it isn't one of these, or can't be", () => {
    for (const said of ["write to the three schools that asked", "why did sign-ups fall 20% last week", "find 20 offices to ask", "what if we opened a second shop", "set join to 300%", "email 55 offices about the price"]) expect([said, doIn(said, h)]).toEqual([said, []]);
  });
  it("offers each when it could be more than one", () => expect(doIn("set the month to 8", h).length).toBeGreaterThan(1));
  it("says from what to what", () => expect(doIn("price 55", h)[0]?.says).toBe("Price of a cake: $42 to $55"));
});

describe("said plainly, done here", () => {
  const all = (ways: string[], like: object) => {
    for (const said of ways) expect([said, doIn(said, h)[0]]).toMatchObject([said, like]);
  };
  it("takes a card away", () => all(["delete the plan", "remove plan", "get rid of the plan card", "take the plan away", "close the notes", "please remove the plan."], { take: "plan" }));
  it("knows this from the rest", () => all(["remove this", "delete it", "take this away", "get rid of this one", "close that"], { take: "rivals" }));
  it("undoes", () => all(["undo", "undo that", "take that back", "put it back", "undo the last change", "never mind"], { undo: true }));
  it("goes to a business", () => all(["go to Demo Books", "open demo books", "take me to books", "switch to Demo Books", "show me demo books"], { to: "demo-books" }));
  it("goes to a card", () => all(["show me the plan", "go to the plan", "where's the plan", "open the plan", "find the plan"], { show: "plan" }));
  it("shows what waits", () => all(["what's waiting on me", "what needs me", "show me what's waiting", "anything for me to approve", "what is waiting", "is anything waiting on me?"], { show: "decide" }));
  it("fills the screen", () => all(["full screen", "fullscreen", "make this full screen", "maximize it", "expand this"], { fill: "rivals" }));
  it("steers an agent", () => {
    all(["stop the note writing", "stop writing the note", "cancel the note", "stop Claude", "kill the note work"], { acts: [{ act: "stop", on: "b/work/1" }] });
    all(["pause", "pause it", "pause the note", "hold the note", "pause Claude"], { acts: [{ act: "pause", on: "b/work/1" }] });
    all(["resume", "continue the supermarkets", "carry on with supermarkets", "resume codex", "restart it"], { acts: [{ act: "resume-run", on: "b/work/2" }] });
    expect(doIn("stop everything", h)[0]?.acts).toHaveLength(2);
    // Two could be meant, so neither is guessed.
    expect(doIn("stop it", h)).toEqual([]);
  });
  it("renames, moves and writes", () => {
    for (const said of ["rename the plan to March", "rename plan as March"]) expect(after(doIn(said, h)[0]).surfaces[3]?.name).toBe("March");
    expect(after(doIn("rename the workspace to Offices first", h)[0]).name).toBe("Offices first");
    for (const said of ["move the plan to the top", "put the plan first", "bring plan to the front"]) expect(after(doIn(said, h)[0]).surfaces[0]?.id).toBe("plan");
    expect(after(doIn("move the plan above the comparison", h)[0]).surfaces.map((s) => s.id)).toEqual(["takes", "ways", "plan", "rivals", "decide"]);
    for (const said of ["add call the landlord to the plan", "write down: call the landlord in the plan", "put call the landlord on the plan"]) expect(after(doIn(said, h)[0]).surfaces[3]?.text).toBe("# Plan\n\n- [ ] Ask the stall\n- [ ] Call the landlord");
  });
});

describe("what an act says it did", () => {
  it("is told without addresses", () => {
    expect(plainly("Side by side: kit/surface/main.side-by-side.")).toBe("Side by side.");
    expect(plainly("Claude started: kit/work/12.")).toBe("Claude started.");
    expect(plainly("Forked to kit/workspace/pricing-2. Claude started: kit/work/3.")).toBe("Forked. Claude started.");
  });
});

it("adds something blank to work on, however it's said", () => {
  for (const said of ["add a note", "add a page of notes", "new doc", "give me a blank document", "can you add some notes"]) expect(doIn(said, h)[0]?.ops?.[0]).toMatchObject({ put: { shows: "document", name: "Page of notes" } });
  for (const [said, shows] of [["add a comparison table", "compare"], ["add a calculator", "model"], ["make a list", "list"], ["add a canvas", "canvas"]] as const) expect(doIn(said, h)[0]?.ops?.[0]).toMatchObject({ put: { shows } });
  for (const said of ["add a price to the offer", "make a game", "add three schools"]) expect(doIn(said, h).some((d) => d.says.startsWith("Add page") || d.says.startsWith("Add something"))).toBe(false);
});
