import { describe, expect, test } from "vitest";
import { boxAt, CIRCLES, type Facts, type Flow, FlowError, flowWords, next, outs, readFlow, type Rule, ruleOf, setOff, troubles, walk, type Walker, writeFlow } from "../src/core/flow.ts";
import { SORTS } from "../src/core/signals.ts";
import { STARTERS } from "../src/core/starters.ts";
import { announces } from "../src/core/growth.ts";

const chart = (...lines: string[]) => ["flowchart LR", ...lines.map((l) => `  ${l}`)].join("\n");
// Read, written and read again is the same drawing, and writing it again is the same text.
const same = (text: string): Flow => {
  const f = readFlow(text);
  const again = readFlow(writeFlow(f));
  expect(again).toEqual(f);
  expect(writeFlow(again)).toBe(writeFlow(f));
  return f;
};
const box = (f: Flow, id: string) => {
  const b = boxAt(f, id);
  if (!b) throw new Error(`no ${id}`);
  return b;
};

const EVERY = chart(
  'a(["signal: Someone asks / found"])',
  'b["people: Exterminators nearby, 120"]',
  'c{"if: Worth a message?"}',
  'd[["agent: Writer / Write two lines / every morning / on its own"]]',
  'e["wait: Give them time, 3"]',
  'f["yes: Jacob calls"]',
  'g["page: The kit"]',
  'h["split: Old or new, 30"]',
  'i["price: One kit, 295"]',
  'j["money: Kit sales"]',
  'k["goal: This month, 10000"]',
  'l["note: Leave them alone"]',
  "a --> c",
  'c -->|"jobs a month over 40, ~15%"| f',
  'c -->|"otherwise"| d',
  "d --> e",
  "e -->|~30%| g",
  "g --> h",
  "h -->|50%| i",
  "h -->|50%| l",
  "i --> j",
  "j --> k",
  "d -.- b",
);

describe("text to drawing and back", () => {
  test("every kind of box", () => {
    const f = same(EVERY);
    expect(f.boxes.map((b) => b.kind)).toEqual(["signal", "people", "if", "agent", "wait", "yes", "page", "split", "price", "money", "goal", "note"]);
    expect(box(f, "a")).toMatchObject({ title: "Someone asks", sort: "found" });
    expect(box(f, "d")).toMatchObject({ title: "Writer", job: "Write two lines", when: "every morning", asks: false });
    expect(box(f, "h").val).toBe(30);
    expect(f.links.find((l) => l.a === "c")).toMatchObject({ rule: "jobs a month over 40", rate: 15, guess: true });
    expect(f.links.find((l) => l.tie)).toMatchObject({ a: "d", b: "b", rate: null });
    expect(writeFlow(f)).toBe(EVERY);
  });

  test("plain Mermaid somebody else wrote", () => {
    const f = same("flowchart TD\n A[Christmas] -->|Get money| B(Go shopping)\n B --> C{Let me think}\n C -->|One| D[Laptop]\n C -->|Two| E[iPhone]\n C -- Three --> F[fa:fa-car Car]");
    expect(f.dir).toBe("TD");
    expect(box(f, "C").kind).toBe("if");
    expect(f.links.filter((l) => l.a === "C").map((l) => l.rule)).toEqual(["One", "Two", "Three"]);
    const g = same('```mermaid\n---\ntitle: x\n---\n%%{init: {"theme":"dark"}}%%\n%% at a 10 20\ngraph LR;\n  subgraph one [First]\n    a((Start)):::hot ==> b{{Sure?}}; b -. maybe .-> c[(Data)]\n  end\n  b & c --> d & e>Flag] --o f[/Slant/]\n  g-h --- a\n  classDef hot fill:#f00\n  class a hot\n```');
    expect(g.boxes.map((b) => b.id).sort()).toEqual(["a", "b", "c", "d", "e", "f", "g-h"]);
    expect(box(g, "c").title).toBe("Data");
    expect(box(g, "f").title).toBe("Slant");
    expect(g.links.map((l) => `${l.a}>${l.b}`)).toEqual(["a>b", "b>c", "b>d", "b>e", "c>d", "c>e", "d>f", "e>f", "g-h>a"]);
    expect(g.links.every((l) => !l.tie)).toBe(true);
    expect(same("flowchart LR\n end --> call").boxes.map((b) => b.id)).toEqual(["end1", "call1"]);
  });

  test("titles with anything in them survive", () => {
    const titles = ['Say "hi" [now] {or} later | never', "A / B, or: C; D", "Price <br> and <b>bold</b> #35; `code`", "🎉 Überraschung — 価格　¿Cuánto?", 'ends with ]" --> x', "1,000 reasons, 5", "%% not a comment", "a -> b >= c < d", "#1 choice"];
    for (const t of titles) {
      const f: Flow = {
        dir: "LR",
        boxes: [
          { id: "s", kind: "signal", val: null, title: t, sort: "citewatch.example/cited" },
          { id: "a", kind: "agent", val: null, title: t, job: t, when: "when I say", asks: true },
          { id: "n", kind: "note", val: null, title: t },
          { id: "w", kind: "wait", val: 2, title: t },
          { id: "i", kind: "if", val: null, title: t },
        ],
        links: [{ a: "i", b: "n", rate: 20, guess: true, rule: 'says "too dear" (or close), under 5%', tie: false }],
      };
      const back = readFlow(writeFlow(f));
      expect(back.boxes).toEqual(f.boxes);
      expect(back.links).toEqual(f.links);
      same(writeFlow(f));
    }
    // A rule that ends in a number of per cent isn't taken for the share.
    const f = same(chart('i{"if: x"}', 'i -->|"discount over 5%"| n', 'i -->|"off 10%, 40%"| m', "i -->|30%| o"));
    expect(f.links.map((l) => [l.rule, l.rate])).toEqual([["discount over 5%", null], ["off 10%", 40], ["otherwise", 30]]);
  });

  test("the wordings the drawing app and people use", () => {
    const f = readFlow(chart('a["claude: Write the hello"]', 'b["wait: 3 days"]', 'c["wait: Hold on, 2 weeks"]', 'd["price: $1,475"]', 'e["goal: This month, $10k"]', 's(["signal: Someone pays / Payment"])', 't(["signal: Asks about A / B testing"])', 'g[["agent: Helper / Do it / / asks first, in your own words"]]'));
    expect(box(f, "a")).toMatchObject({ kind: "agent", title: "Writer", job: "Write the hello", asks: true });
    expect(box(f, "b").val).toBe(3);
    expect(box(f, "c").val).toBe(14);
    expect(box(f, "d").val).toBe(1475);
    expect(box(f, "e").val).toBe(10_000);
    expect(box(f, "s")).toMatchObject({ sort: "payment", title: "Someone pays" });
    expect(box(f, "t")).toMatchObject({ title: "Asks about A / B testing" });
    expect(box(f, "t").sort).toBeUndefined();
    expect(box(f, "g")).toMatchObject({ asks: true, when: "as they come" });
  });

  test("what can't be read says which line", () => {
    const line = (text: string) => {
      try {
        readFlow(text);
      } catch (e) {
        return e instanceof FlowError ? e.line : -1;
      }
      return 0;
    };
    expect(line(chart("a --> b", "c[unfinished"))).toBe(3);
    expect(line(chart("a b"))).toBe(2);
    expect(line(chart("a -->"))).toBe(2);
    expect(line(chart("a --> a"))).toBe(2);
    expect(line("sequenceDiagram\n A->>B: hi")).toBe(1);
  });
});

describe("rules", () => {
  const eq = (fact: string, to: string): Rule => ({ is: "same", fact, to });
  const num = (is: "over" | "under", fact: string, than: number, or = false): Rule => ({ is, fact, than, or });
  const each = (to: Rule, words: string[]) => {
    for (const w of words) expect({ w, r: ruleOf(w) }).toEqual({ w, r: to });
  };

  test("replies", () => {
    each(eq("replied", "yes"), ["replied", "they replied", "they reply", "if they reply", "when they answer", "Has replied.", "they’ve replied", "they have answered", "wrote back", "they write back", "got back to us", "we heard back", "reply"]);
    each(eq("replied", "no"), ["no reply", "no answer", "didn't reply", "they didn’t reply", "hasn't replied", "haven't answered", "never wrote back", "without a reply", "not replied yet", "did not respond", "went quiet", "silence", "nobody answered", "heard nothing back", "no reply after 3 days", "ghosted us"]);
  });

  test("paying", () => {
    each(eq("paid", "yes"), ["paid", "they pay", "bought", "they buy", "has paid", "made a purchase", "purchased it", "if they've bought"]);
    each(eq("paid", "no"), ["didn't pay", "hasn't paid", "not paid", "no payment", "never bought", "without buying", "left without paying", "they don't buy", "isn't paid"]);
  });

  test("amounts", () => {
    each(num("over", "jobs a month", 40), ["jobs a month over 40", "jobs a month > 40", "jobs a month is more than 40", "over 40 jobs a month", "jobs a month above 40"]);
    each(num("over", "amount", 40), ["over $40", "paid over 40", "they paid more than $40", "amount > 40", "spent more than 40 dollars", "payment above $40", "over $40 a month"]);
    each(num("over", "amount", 2000, true), ["spend at least $2k", "spend $2,000 or more", "amount >= 2000", "$2000+", "no less than $2,000"]);
    each(num("over", "rooms", 3, true), ["at least 3 rooms", "3 rooms or more", "3+ rooms", "rooms ≥ 3", "three or more rooms"]);
    each(num("under", "rooms", 10), ["under 10 rooms", "rooms below 10", "fewer than 10 rooms", "rooms < 10", "rooms are less than 10"]);
    each(num("under", "rooms", 10, true), ["at most 10 rooms", "up to 10 rooms", "rooms 10 or fewer", "no more than 10 rooms"]);
    expect(ruleOf("over 40", "How many rooms?")).toEqual(num("over", "rooms", 40));
  });

  test("tries", () => {
    each(num("over", "tries", 2), ["tries over 2", "more than twice", "tried more than 2 times", "over two tries", "number of tries over 2"]);
    each(num("over", "tries", 3, true), ["after 3 tries", "third time", "3rd try", "tried three times", "3 times already", "at least 3 tries", "3 tries or more"]);
  });

  test("negations and having", () => {
    each(eq("website", "no"), ["no website", "doesn't have a website", "without a website", "has no website", "they don't have a website", "hasn't got a website"]);
    each(eq("website", "yes"), ["has a website", "have a website", "with a website", "they've got a website", "has website"]);
    each(eq("signed up", "no"), ["not signed up", "hasn't signed up", "didn't sign up", "never signed up", "no signup"]);
    each(eq("opened", "no"), ["didn't open", "not opened", "haven't opened it", "never opens", "did not open it yet"]);
    each(eq("plan", "free"), ["plan is free", "plan = free", "plan == free"]);
    for (const w of ["plan is not free", "plan isn't free", "plan != free", "plan is anything but free", "plan is other than free"]) expect(ruleOf(w)).toEqual({ is: "differs", fact: "plan", to: "free" });
  });

  test("yes and no answer the question", () => {
    expect(ruleOf("yes", "Signed up?")).toEqual(eq("signed up", "yes"));
    expect(ruleOf("No", "Did they pay?")).toEqual(eq("paid", "no"));
    expect(ruleOf("yes", "Have they replied?")).toEqual(eq("replied", "yes"));
    expect(ruleOf("no", "Do they have a website?")).toMatchObject({ fact: expect.stringContaining("website") as string, to: "no" });
  });

  test("what takes reading is left to be judged", () => {
    for (const w of [
      "sounds interested", "seems keen", "they're interested", "they are interested", "wants to hear more", "interested in a demo", "not interested", "doesn't sound interested",
      "asked about the price", "asks how much it costs", "wants to know the price", "is asking about pricing", "mentions price", "asks what it costs",
      "seems angry", "is upset", "sounds annoyed", "they're frustrated", "complains about it", "didn't like it",
      "says maybe later", "said not now", "maybe after the busy season", "sounds busy", "they mention a competitor", "no thanks", "wants to pay over 100",
      "price is too high", "this is urgent", "they're a plumber", "said yes", "it's a good fit for us", "didn't understand the offer",
    ]) expect(ruleOf(w)).toEqual({ is: "judge", says: w });
  });

  test("everyone else", () => {
    each({ is: "else" }, ["", "otherwise", "Else", "anything else", "everyone else", "the rest", "none of these", "if not", "default", "in any other case", "Otherwise."]);
  });
});

describe("what comes next", () => {
  const DAY = 86_400_000;
  const f = readFlow(chart('s(["signal: x / found"])', 'a[["agent: W / do / every morning / asks first"]]', 'w["wait: give, 3"]', 'q{"if: What came back?"}', 'y["yes: call"]', 'p["split: two, 50"]', "n1[one]", "n2[two]", 's --> a', "a --> w", "w --> q", 'q -->|"sounds interested"| y', 'q -->|"tries over 2"| n1', 'q -->|"no reply"| w', "y --> p", "p --> n1", "p --> n2"));
  const at = (id: string, o: Partial<Walker> = {}): Walker => ({ ...setOff(id, {}, 0, 10), ...o });
  const to = (w: Walker, now = 0) => {
    const n = next(f, w, now);
    return n.do === "go" ? n.link.b : n.do;
  };

  test("each kind of box", () => {
    expect(to(at("s"))).toBe("a");
    expect(next(f, at("a"), 0, () => 500)).toEqual({ do: "wait", until: 500 });
    expect(next(f, at("a"), 500, () => 500)).toMatchObject({ do: "wake", box: { id: "a" } });
    expect(next(f, at("a"), 0)).toEqual({ do: "wait", until: DAY });
    expect(to(at("a", { ready: true }))).toBe("w");
    expect(next(f, at("w"), 0)).toEqual({ do: "wait", until: 3 * DAY });
    expect(to(at("w"), 3 * DAY)).toBe("q");
    expect(to(at("w", { heard: true }))).toBe("q");
    expect(to(at("y"))).toBe("yes");
    expect(to(at("y", { ready: true }))).toBe("p");
    expect(to(at("p", { roll: 10 }))).toBe("n2");
    expect(to(at("p", { roll: 90 }))).toBe("n1");
    expect(next(f, at("n1"), 0)).toEqual({ do: "end", why: "arrived" });
    expect(next(f, at("gone"), 0)).toEqual({ do: "end", why: "box is gone" });
    expect(next(f, at("q", { visits: { q: CIRCLES + 1 } }), 0)).toEqual({ do: "end", why: "going in circles" });
  });

  test("decisions", () => {
    expect(to(at("q"))).toBe("w");
    expect(next(f, at("q", { facts: { said: "go on" } }), 0)).toMatchObject({ do: "judge", says: ["sounds interested"] });
    expect(to(at("q", { facts: { said: "go on" }, judged: ["sounds interested"] }))).toBe("y");
    expect(to(at("q", { facts: { said: "hm", replied: true }, judged: [] }))).toBe("end");
    expect(next(f, at("q", { facts: { replied: true } }), 0)).toEqual({ do: "end", why: "no rule fits" });
    expect(to(at("q", { visits: { q: 3 } }))).toBe("n1");
    const g = readFlow(chart('q{"if: q"}', 'q -->|"jobs a month over 40"| a', 'q -->|"otherwise"| b'));
    for (const [facts, b] of [[{ jobs_a_month: 41 }, "a"], [{ jobsAMonth: "1,200" }, "a"], [{ "jobs a month": 40 }, "b"], [{}, "b"]] as [Facts, string][]) expect(next(g, setOff("q", facts, 0, 0), 0)).toMatchObject({ link: { b } });
  });

  test("a loop goes round until a rule lets it out", () => {
    let w = setOff("s", {}, 0, 10);
    const been: string[] = [];
    for (let now = 0; been.length < 30; ) {
      const n = next(f, w, now);
      if (n.do === "go") w = walk(w, n.link.b, now, 10);
      else if (n.do === "wait") now = n.until;
      else if (n.do === "wake") w = { ...w, ready: true };
      else break;
      been.push(w.at);
    }
    expect(w.at).toBe("n1");
    expect(w.visits.q).toBe(3);
  });

  test("up to them when nobody can be moved on", () => {
    const g = readFlow(chart("a -->|8%| b"));
    expect(next(g, setOff("a", {}, 0, 0), 0)).toMatchObject({ do: "theirs", links: [{ b: "b" }] });
  });
});

describe("what's wrong and in words", () => {
  const says = (...lines: string[]) => troubles(readFlow(chart(...lines))).map((t) => [t.box, t.stops]);
  const start = 's(["signal: x / found"])';
  test("troubles", () => {
    expect(says("a[x]")).toEqual([[null, true]]);
    expect(says('s(["signal: x"])', "s --> a")).toEqual([["s", true]]);
    expect(says(start)).toEqual([["s", true]]);
    expect(says(start, "s --> a", "a --> s")).toContainEqual(["s", true]);
    expect(says(start, "s --> q{Which?}")).toEqual([["q", true]]);
    expect(says(start, "s --> q{Which?}", "q -->|replied| a")).toEqual([["q", false]]);
    expect(says(start, 's --> p["split: two"]', "p --> a")).toEqual([["p", true]]);
    expect(says(start, "s --> a", "a --> b", "b --> a")).toEqual([["a", true]]);
    expect(says(start, "s --> a", "a --> q{More?}", "q -->|tries over 2| b", "q --> a")).toEqual([]);
  });
  test("every box is said plainly", () => {
    const words = flowWords(readFlow(EVERY));
    expect(words).toHaveLength(12);
    expect(words[0]).toBe("When this happens: Someone asks (found). Then “Worth a message?”.");
    expect(words[2]).toBe("Decide: Worth a message?. If jobs a month over 40: “Jacob calls”; Otherwise: “Writer”.");
    expect(words[3]).toBe("Writer (an agent): Write two lines, every morning, without showing you first. It looks after “Exterminators nearby”. Then “Give them time”.");
    expect(words.join(" ")).not.toMatch(/flowchart|-->|\[|\{/);
  });
});

const announced = (f: Flow) => f.boxes.filter((b) => announces(f, b)).map((b) => b.sort);

describe("ready-made flows", () => {
  test.each(STARTERS)("$name", ({ text }) => {
    const f = same(text);
    expect(troubles(f)).toEqual([]);
    for (const b of f.boxes) {
      // A starter may wait for a word only another starter says, and never say one that's Cofork's own.
      if (b.kind === "signal") expect([...Object.keys(SORTS), ...STARTERS.flatMap((s) => announced(readFlow(s.text)))]).toContain(b.sort);
      // Only an agent that finds things out goes unseen.
      if (b.kind === "agent" && b.asks === false) expect(b.title).toBe("Finder");
    }
    expect(f.boxes.some((b) => b.kind === "goal")).toBe(true);
    // Every link can be taken, and every box is got to.
    const seen = new Set(f.boxes.filter((b) => b.kind === "signal").map((b) => b.id));
    for (const id of seen) {
      const out = outs(f, id);
      for (const link of out) {
        const r = box(f, id).kind === "if" ? ruleOf(link.rule ?? "", box(f, id).title) : null;
        const w: Walker = { ...setOff(id, {}, 0, 0), ready: true, heard: true };
        if (r?.is === "same") w.facts = { [r.fact]: r.to };
        if (r?.is === "judge") Object.assign(w, { facts: { said: "x" }, judged: [r.says] });
        if (r?.is === "else" && out.some((l) => ruleOf(l.rule ?? "").is === "judge")) Object.assign(w, { facts: { said: "x" }, judged: [] });
        expect(next(f, w, 0, () => 0)).toEqual({ do: "go", link });
        seen.add(link.b);
      }
      if (!out.length) expect(next(f, { ...setOff(id, {}, 0, 0), ready: true }, 1e12)).toEqual({ do: "end", why: "arrived" });
    }
    expect(seen.size).toBe(f.boxes.length);
  });
  test("each has its own name", () => {
    expect(new Set(STARTERS.map((s) => s.id)).size).toBe(STARTERS.length);
  });
});

// Each is a fact the engine sets when that sort of result comes back (FACT_OF, src/env/engine.ts).
test.each(["replied", "paid", "donated", "booked", "called", "signed up", "visited", "clicked", "subscribed", "installed", "cancelled", "listed"])("“%s” is worked out, not judged", (fact) => {
  expect(ruleOf(fact)).toEqual({ is: "same", fact, to: "yes" });
});
