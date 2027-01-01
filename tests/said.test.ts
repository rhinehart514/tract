// What a person types at a drawing and what changes at once, in many ways of saying each. Anything that
// takes thinking, or says two things, has to come back null so Claude draws it.

import { describe, expect, it } from "vitest";
import { boxAt, filled, flowWords, outs, readFlow, soFar, troubles, writeFlow, type Flow } from "../src/core/flow.ts";
import { said } from "../web/src/flow/said.ts";

const SHORT = readFlow(`flowchart LR
  hotels(["signal: Hotels in Buffalo / row"])
  write[["agent: Writer / write two lines to each / as they come / asks first"]]
  money["money: Sales"]
  hotels --> write
  write --> money
  %% holds hotels hotels-csv
  %% says write "Hi {name},\\n\\nIt's {price} a month."`);
const FULL = readFlow(`flowchart LR
  hotels(["signal: Hotels in Buffalo / row"])
  write[["agent: Writer / write two lines to each / as they come / asks first"]]
  time["wait: Give them time, 3"]
  back{"if: Did they reply?"}
  price["price: A month, 49"]
  money["money: Sales"]
  bye["note: Leave it"]
  hotels --> write
  write --> time
  time --> back
  back -->|"they replied, ~20%"| price
  back -->|"otherwise"| bye
  price --> money
  %% holds hotels hotels-csv
  %% says write "Hi {name}, it's {price} a month."`);
const change = (words: string, f: Flow) => {
  const r = said(words, f);
  if (!r || "act" in r) throw new Error(`“${words}” gave ${JSON.stringify(r)}`);
  // Whatever was said, it can still be written down, read back the same, and turned on.
  expect(readFlow(writeFlow(r.flow))).toEqual(JSON.parse(JSON.stringify(r.flow)));
  expect(boxAt(r.flow, r.focus), words).toBeDefined();
  return r.flow;
};
const stops = (f: Flow) => troubles(f).filter((t) => t.stops).map((t) => t.says);

describe("what a box holds", () => {
  it("is kept in the drawing and read back", () => {
    expect(boxAt(SHORT, "hotels")?.holds).toBe("hotels-csv");
    expect(boxAt(SHORT, "write")?.says).toBe("Hi {name},\n\nIt's {price} a month.");
    expect(readFlow(writeFlow(SHORT))).toEqual(SHORT);
  });
  it("is part of what a person says yes to", () => {
    const words = flowWords(FULL).join("\n");
    expect(words).toContain("hotels-csv");
    expect(words).toContain("it's $49 a month");
  });
  it("fills in what it knows and leaves the rest showing", () => {
    expect(filled(FULL, "Hi {name}, {price}, {Rooms}, {owner}", { name: "Curtiss", rooms: 68 })).toBe("Hi Curtiss, $49, 68, {owner}");
  });
  it("only belongs on a list or an agent, and a broken line is only a comment", () => {
    const f = readFlow(`flowchart LR\n  a["note: A"]\n  b[["agent: B / do / as they come / asks first"]]\n  a --> b\n  %% holds a x\n  %% says b "broken\n  %% says a "words"`);
    expect(f.boxes.some((b) => b.holds || b.says)).toBe(false);
  });
  it("has to have somebody on it before it's turned on", () => {
    expect(stops(readFlow(`flowchart LR\n  a(["signal: Cafes / row"])\n  n["note: N"]\n  a --> n`))).toEqual(["“Cafes” has nobody on it yet. Give it a list."]);
    expect(stops(FULL)).toEqual([]);
  });
});

describe("a drawing that's still being written", () => {
  const text = writeFlow(FULL);
  it("only ever grows, whole boxes at a time", () => {
    let last = 0;
    for (let i = 0; i <= text.length; i += 7) {
      const f = soFar(text.slice(0, i));
      expect(f.boxes.length).toBeGreaterThanOrEqual(last);
      expect(f.boxes.every((b) => b.title !== b.id)).toBe(true);
      last = f.boxes.length;
    }
    expect(soFar(`${text}\n`)).toEqual(FULL);
  });
  it("waits for a box that's named before it's drawn", () => {
    expect(soFar(`flowchart LR\n  a --> b\n  a["note: A"]\n`).boxes.map((b) => b.title)).toEqual(["A"]);
    expect(soFar(`flowchart LR\n  a --> b\n  a["note: A"]\n  b["note: B"]\n`).links).toHaveLength(1);
  });
});

describe("saying a price", () => {
  for (const words of ["make it $79", "charge $79", "set the price to 79", "$79 a month", "price it at $79 per month", "change the price to $79", "make it 79", "can you charge them $79/month?", "let's do $79", "raise the price to 79 dollars"])
    it(words, () => expect(change(words, FULL).boxes.find((b) => b.kind === "price")?.val).toBe(79));
  it("goes up, down, double and half", () => {
    const val = (w: string) => boxAt(change(w, FULL), "price")?.val;
    expect([val("raise the price by $10"), val("drop the price by 10"), val("double the price"), val("raise the price by 100%")]).toEqual([59, 39, 98, 98]);
  });
  it("puts one in where there wasn't any, before the money", () => {
    const f = change("charge $49 a month", SHORT);
    const p = f.boxes.find((b) => b.kind === "price");
    expect(p).toMatchObject({ val: 49, title: "A month" });
    expect(outs(f, p?.id ?? "").map((l) => l.b)).toEqual(["money"]);
    expect(filled(f, boxAt(f, "write")?.says ?? "", { name: "A" })).toContain("$49");
  });
});

describe("trying two prices", () => {
  for (const words of ["test $49 vs $99", "try $49 and $99", "split test 49 or 99 dollars", "$49 or $99?", "test two prices: $49 and $99", "see which price works better, $49 or $99"])
    it(words, () => {
      const f = change(words, FULL);
      expect(f.boxes.filter((b) => b.kind === "price").map((b) => b.val)).toEqual([49, 99]);
      const letters = f.boxes.filter((b) => b.says).map((b) => filled(f, b.says ?? ""));
      expect(letters).toEqual(["Hi {name}, it's $49 a month.", "Hi {name}, it's $99 a month."]);
      expect(outs(f, f.boxes.find((b) => b.kind === "split")?.id ?? "")).toHaveLength(2);
      expect(stops(f)).toEqual([]);
    });
});

describe("following up", () => {
  for (const words of ["follow up with the quiet ones", "nudge anyone who doesn't reply", "chase whoever went quiet", "send a reminder if they don't answer", "follow up", "email them again after 5 days", "add a follow-up", "remind people who never replied"])
    it(words, () => {
      for (const from of [FULL, SHORT]) {
        const f = change(words, from);
        expect(f.boxes.filter((b) => b.title === "Chaser")).toHaveLength(1);
        expect(stops(f)).toEqual([]);
        expect(f.boxes.find((b) => b.kind === "wait")?.val).toBe(/5 days/.test(words) ? 5 : 3);
      }
    });
  it("counts how often, and can be taken out again", () => {
    const once = change("follow up with the quiet ones", FULL);
    const twice = change("follow up twice", once);
    expect(twice.links.some((l) => l.rule === "tries over 2")).toBe(true);
    const none = change("remove the follow-up", twice);
    expect(none.boxes.map((b) => b.id).sort()).toEqual(FULL.boxes.map((b) => b.id).sort());
    expect(stops(none)).toEqual([]);
  });
});

describe("who it goes to", () => {
  for (const [words, title] of [["what about restaurants?", "Restaurants"], ["also try dentists", "Dentists"], ["do cafes too", "Cafes"], ["also sell to landlords in Buffalo", "Landlords in Buffalo"], ["how about property managers", "Property managers"]] as const)
    it(words, () => {
      const f = change(words, FULL);
      expect(f.boxes.filter((b) => b.kind === "signal").map((b) => b.title)).toEqual(["Hotels in Buffalo", title]);
      // Another list is theirs to give: it never borrows the first one's people.
      expect(f.boxes.find((b) => b.title === title)?.holds).toBeUndefined();
      expect(f.boxes.filter((b) => b.kind === "price")).toHaveLength(1);
      const less = change(`remove ${title}`, f);
      expect(less.boxes.map((b) => b.id)).toEqual(FULL.boxes.map((b) => b.id));
    });
  for (const [words, rule] of [["only the ones with a website", "has a website"], ["only hotels that have over 50 rooms", "has over 50 rooms"], ["just the ones without a pest contract", "no pest contract"], ["only write to places in Amherst", "is in Amherst"], ["only the ones who complained about mice", "complained about mice"]] as const)
    it(words, () => {
      const f = change(words, FULL);
      expect(outs(f, "worth")[0]?.rule).toBe(rule);
      expect(outs(f, "hotels").map((l) => l.b)).toEqual(["worth"]);
      expect(writeFlow(change("everyone again", f))).toBe(writeFlow(FULL));
    });
  for (const words of ["every Monday", "find new ones every week", "run it weekly", "every day", "keep adding more people each morning"])
    it(words, () => {
      const f = change(words, FULL);
      expect(f.boxes.some((b) => b.sort === (/day$|morning/.test(words) && !/Monday/.test(words) ? "day" : "week"))).toBe(true);
      expect(f.links.some((l) => l.tie && l.b === "hotels")).toBe(true);
      expect(stops(f)).toEqual([]);
    });
});

describe("waiting, asking and taking out", () => {
  for (const words of ["wait 5 days", "give them 5 days", "wait five days", "give it 5 days", "wait at least 5 days"]) it(words, () => expect(boxAt(change(words, FULL), "time")?.val).toBe(5));
  it("weeks", () => expect(boxAt(change("give them a week", FULL), "time")?.val).toBe(7));
  const loose = readFlow(writeFlow(FULL).replace("asks first", "on its own"));
  for (const words of ["ask me first", "show me before you send", "don't send anything without asking me", "let me check them first", "check with me before sending"]) it(words, () => expect(boxAt(change(words, loose), "write")?.asks).toBe(true));
  for (const [words, id] of [["remove the price", "price"], ["take out the wait", "time"], ["skip “Leave it”", "bye"]] as const)
    it(words, () => {
      const f = change(words, FULL);
      expect(boxAt(f, id)).toBeUndefined();
      expect(f.links.every((l) => boxAt(f, l.a) && boxAt(f, l.b))).toBe(true);
    });
  for (const [words, act] of [["undo", "undo"], ["undo that", "undo"], ["redo", "redo"], ["run it", "run"], ["try it", "run"], ["ok go", "run"], ["test it again", "run"]] as const) it(words, () => expect(said(words, FULL)).toEqual({ act }));
});

describe("what takes thinking goes to Claude", () => {
  for (const words of [
    "make the letter friendlier",
    "charge $79 and follow up with the quiet ones",
    "what about these emails",
    "add a landing page",
    "follow up by calling the manager",
    "sell to dentists instead",
    "wait for them to open it",
    "make it better",
    "offer 20% off to anyone who replies late",
    "only write to ones with a website and then charge them $20",
    "should I charge more?",
    "never ask me",
    "don't ask me first",
    "remove the thing that isn't working",
    "I want to sell rodent checks to hotels for $49 a month",
    "give them 10 reviews",
    "",
  ])
    it(words || "nothing", () => expect(said(words, FULL)).toBeNull());
});

describe("a price written into its name", () => {
  for (const [words, title, val] of [["$89 a month", "A month", 89], ["A month, 49", "A month", 49], ["$1,200 / year", "Year", 1200], ["$5", "$5", 5], ["Lunch box, $12", "Lunch box", 12]] as const)
    it(words, () => expect(readFlow(`flowchart LR\n  p["price: ${words}"]`).boxes[0]).toMatchObject({ val, title }));
});
