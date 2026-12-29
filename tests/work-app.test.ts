// The pure parts of the workspace screen: changes made before the server has them, what a hand on a
// card means, whose name shows on it, and how the one input reads a sentence.

import { afterEach, describe, expect, it, vi } from "vitest";
import { firstWorkspace, type Op, type Workspace } from "../src/core/workspace.ts";
import { addressIn, hashOf, workspaceIn } from "../web/src/now/where.ts";
import { acrossFor, afterOf, beside, boxes, dropAt, moved, snap, needOf } from "../web/src/work/grid.ts";
import { read, verbIn, VERB_IDS, workspaceIn as workspaceSaid, type Context, type VerbId } from "../web/src/work/intent.ts";
import { changed, touched, when } from "../web/src/work/presence.ts";
import { createSync, joinOps, mergePatch, replay, RETRY, SETTLE, type Wire } from "../web/src/work/sync.ts";

const base = (): Workspace => ({ ...firstWorkspace("Acme"), n: 3 });
const ids = (w: Workspace) => w.surfaces.map((s) => s.id);
const tick = () => new Promise<void>((r) => queueMicrotask(r));
const settle = async () => {
  for (let i = 0; i < 20; i++) await tick();
};

// A server that applies what it's sent, when let.
const server = () => {
  let w = base();
  const sent: { id: string; ops: Op[] }[] = [];
  let down = false;
  let refuse = "";
  let n = 0;
  const wire: Wire = {
    newId: () => `c${++n}`,
    send: (id, ops) => {
      if (down) return Promise.reject(new Error("offline"));
      sent.push({ id, ops });
      if (refuse) return Promise.resolve({ refused: refuse });
      w = replay(w, [{ id, ops, holding: false, sent: true }]);
      return Promise.resolve(null);
    },
    read: () => Promise.resolve(w),
  };
  return { wire, sent, get: () => w, set: (next: Workspace) => (w = next), down: (v: boolean) => (down = v), refuse: (v: string) => (refuse = v) };
};

describe("changes before the server has them", () => {
  afterEach(() => vi.useRealTimers());

  it("shows at once and is let go once it's read back", async () => {
    const s = server();
    const sync = createSync(s.wire);
    sync.see(s.get());
    sync.change([{ drop: "waiting" }]);
    expect(ids(sync.get().view as Workspace)).not.toContain("waiting");
    await settle();
    expect(sync.get().queue).toEqual([]);
    expect(ids(sync.get().server as Workspace)).not.toContain("waiting");
  });

  it("keeps somebody else's change under one that isn't sent yet", async () => {
    const s = server();
    s.down(true);
    const sync = createSync(s.wire);
    sync.see(s.get());
    sync.change([{ set: { id: "ideas", name: "Where to go" } }]);
    await settle();
    sync.see({ ...replay(s.get(), [{ id: "x", ops: [{ set: { id: "work", name: "Theirs" } }], holding: false, sent: true }]), n: 9 });
    const names = (sync.get().view as Workspace).surfaces.map((x) => x.name);
    expect(names).toContain("Where to go");
    expect(names).toContain("Theirs");
    expect(sync.get().unsent).toBe(true);
  });

  it("doesn't say a change twice when the server's own news of it lands before its answer", async () => {
    let w: Workspace = { ...base(), surfaces: [{ id: "d", shows: "document", name: "d", text: "title\nend" }] };
    let answer = () => {};
    let n = 0;
    const sync = createSync({
      newId: () => `c${++n}`,
      read: () => Promise.resolve(w),
      send: (id, ops) => {
        w = replay(w, [{ id, ops, holding: false, sent: true }]);
        return n > 1 ? Promise.resolve(null) : new Promise((r) => (answer = () => r(null)));
      },
    });
    const text = () => (sync.get().view as Workspace).surfaces[0]?.text ?? "";
    sync.see(w);
    w = replay(w, [{ id: "x", ops: [{ set: { id: "d", text: "title\nend\ntheirs" } }], holding: false, sent: true }]);
    sync.change([{ set: { id: "d", text: "title\nend\nmine" }, over: "title\nend" }]);
    await settle();
    sync.see(w);
    expect(text()).toBe("title\nend\nmine");
    sync.change([{ set: { id: "d", text: `${text()}!` }, over: text() }]);
    answer();
    await settle();
    expect(text()).toBe("title\nend\ntheirs\n\nmine!");
    expect(w.surfaces[0]?.text).toBe(text());
  });

  it("passes over what somebody else has since taken away", () => {
    const w = replay(base(), [{ id: "a", ops: [{ set: { id: "gone", name: "x" } }, { drop: "work" }], holding: false, sent: false }]);
    expect(ids(w)).toEqual(["ideas", "waiting", "loops", "numbers"]);
  });

  it("makes one change of a gesture", async () => {
    vi.useFakeTimers();
    const s = server();
    const sync = createSync(s.wire);
    sync.see(s.get());
    for (const w of [5, 6, 7]) sync.change([{ set: { id: "ideas", w } }], "size:ideas");
    expect(s.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(SETTLE + 10);
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]?.ops).toEqual([{ set: { id: "ideas", w: 7 } }]);
  });

  it("sends what was gathering before what comes after", async () => {
    vi.useFakeTimers();
    const s = server();
    const sync = createSync(s.wire);
    sync.see(s.get());
    sync.change([{ set: { id: "ideas", h: 4 } }], "k");
    sync.change([{ drop: "loops" }]);
    await vi.advanceTimersByTimeAsync(10);
    expect(s.sent.map((x) => Object.keys(x.ops[0] as object)[0])).toEqual(["set", "drop"]);
  });

  it("says plainly when one is refused, and takes it off the screen", async () => {
    const s = server();
    s.refuse("Too many.");
    const sync = createSync(s.wire);
    sync.see(s.get());
    sync.change([{ drop: "loops" }]);
    await settle();
    expect(sync.get().refused).toBe("Too many.");
    expect(ids(sync.get().view as Workspace)).toContain("loops");
  });

  it("tries again after the line was down, with the same id", async () => {
    vi.useFakeTimers();
    const s = server();
    s.down(true);
    const sync = createSync(s.wire);
    sync.see(s.get());
    sync.change([{ drop: "loops" }]);
    await vi.advanceTimersByTimeAsync(10);
    expect(await sync.flush()).toBe(false);
    s.down(false);
    await vi.advanceTimersByTimeAsync(RETRY + 10);
    expect(s.sent.map((x) => x.id)).toEqual(["c1"]);
    expect(sync.get().unsent).toBe(false);
  });

  it("ignores an answer older than what it has", () => {
    const sync = createSync(server().wire);
    sync.see({ ...base(), n: 5 });
    sync.see({ ...base(), n: 4, name: "Old" });
    expect(sync.get().view?.name).toBe("Acme");
  });

  it("joins patches, and a null still takes a field away", () => {
    expect(mergePatch({ id: "a", place: { n1: [1, 2] } }, { id: "a", place: { n2: [3, 4] }, says: null })).toEqual({ id: "a", place: { n1: [1, 2], n2: [3, 4] }, says: null });
    expect(mergePatch([{ id: "r", name: "A" }], [{ id: "r", good: "up" }, { id: "s" }])).toEqual([{ id: "r", name: "A", good: "up" }, { id: "s" }]);
    expect(joinOps([{ set: { id: "a", w: 2 } }], [{ drop: "b" }, { set: { id: "a", h: 3 } }])).toHaveLength(3);
  });
});

describe("a hand on a card", () => {
  const { boxes: all } = boxes(base().surfaces, 1200, 12);
  it("is twelve across with room, six with less, one on a phone", () => {
    expect([acrossFor(1200), acrossFor(800), acrossFor(390), acrossFor(850, 1150)]).toEqual([12, 6, 1, 12]);
  });
  it("lays out without overlap and snaps a dragged edge", () => {
    for (const a of all) for (const b of all) if (a !== b) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    const ideas = all[0] as (typeof all)[number];
    expect(snap(ideas, 1200, 12)).toEqual({ w: 8, h: 7 });
    expect(snap({ w: ideas.w + 100, h: ideas.h + 100 }, 1200, 12)).toEqual({ w: 9, h: 8 });
  });
  it("gives an empty list a line's room, and never more than a few rows", () => {
    const list = { id: "l", shows: "list", name: "L" } as const;
    expect([needOf(list, 0), needOf(list, 1), needOf(list, 200)]).toEqual([2, 2, 5]);
    expect(needOf({ ...list, shows: "document" }, 0)).toBeNull();
    // A height somebody chose stands.
    expect(boxes([{ ...list, h: 9 }], 1200, 12, new Map([["l", 2]])).boxes[0]?.h).toBe(9 * 98 - 14);
  });
  it("goes before or after the card under it", () => {
    const [ideas, waiting] = all as [(typeof all)[number], (typeof all)[number]];
    expect(dropAt(all, "waiting", { x: ideas.x + 10, y: ideas.y + 10 })?.after).toBeNull();
    expect(dropAt(all, "ideas", { x: waiting.x + waiting.w - 5, y: waiting.y + 5 })?.after).toBe("waiting");
    expect(dropAt(all, "ideas", { x: -500, y: 10 })).toBeUndefined();
    expect(dropAt(all, "ideas", { x: 10, y: 5000 })?.after).toBe("numbers");
    const list = base().surfaces;
    expect(moved(list, "loops", null).map((s) => s.id)[0]).toBe("loops");
    expect(afterOf(list, "waiting")).toBe("ideas");
  });
  it("arrows go to the card that way", () => {
    expect(beside(all, "ideas", "ArrowRight")).toBe("waiting");
    expect(beside(all, "ideas", "ArrowDown")).toBe("work");
    expect(beside(all, "loops", "ArrowLeft")).toBe("work");
    expect(beside(all, "work", "ArrowLeft")).toBeNull();
  });
});

describe("whose name shows", () => {
  const was = base();
  const next = replay(was, [{ id: "a", ops: [{ put: { id: "model", shows: "document", name: "Pricing", text: "" } }], holding: false, sent: true }]);
  const agent = { n: 4, by: { name: "Claude", is: "agent" }, says: "Added “Pricing”.", at: "2026-12-29 12:00:00" };
  it("tags what an agent added", () => {
    expect([...touched(was, next, [agent], Date.now())]).toEqual([["model", "Claude"]]);
  });
  it("says nothing about a person's own", () => {
    expect(touched(was, next, [{ ...agent, by: { name: "You", is: "person" } }], Date.now()).size).toBe(0);
  });
  it("on first sight, tags only what was just done", () => {
    expect(touched(null, next, [agent], when(agent.at) + 1000).get("model")).toBe("Claude");
    expect(touched(null, next, [agent], when(agent.at) + 60_000).size).toBe(0);
    expect(changed(was.surfaces, next.surfaces)).toEqual(["model"]);
  });
});

const ctx: Context = { picked: 2, acts: [...VERB_IDS, "direct", "goal"].map((id) => ({ id, label: id === "goal" ? "Set a goal" : id })), commands: [{ id: "map", label: "Open the map" }] };
const SAID: Record<VerbId, string[]> = {
  compare: ["compare", "put these side by side", "which of these is better", "which one is best?", "line them up side by side", "versus"],
  explore: ["explore", "look for more ideas", "what else could we do", "brainstorm", "find me other angles", "branch out"],
  fork: ["fork this", "try a different way", "another version of this", "duplicate it", "make a copy of this"],
  simulate: ["simulate", "what if we charge 30", "play with the numbers", "model this", "would this pay"],
  execute: ["execute", "make it happen", "do it", "get this ready", "ship it", "go live with this"],
  watch: ["watch this", "keep an eye on it", "tell me if the price changes", "monitor it", "track this", "let me know when they reply"],
  verify: ["verify", "check this", "is this true?", "fact check it", "double-check that", "does it hold up"],
  reuse: ["reuse this", "use this in another business", "use elsewhere", "bring this to the other one", "apply it to acme"],
  transform: ["turn this into a table", "make it a document", "convert to a list", "transform into a model", "show this as a canvas"],
};
describe("the one input", () => {
  for (const [verb, ways] of Object.entries(SAID))
    it(`reads ${verb} however it's said`, () => {
      for (const way of ways) expect([way, verbIn(way)?.verb]).toEqual([way, verb]);
      expect(read(ways[0] ?? "", ctx)[0]).toMatchObject({ is: "verb", verb });
    });

  it("keeps the words that go with a verb", () => {
    expect(verbIn("explore schools and libraries")).toEqual({ verb: "explore", words: "schools and libraries" });
    expect(verbIn("compare on price and reach")?.words).toBe("on price and reach");
    expect(verbIn("turn this into a table")).toEqual({ verb: "transform", words: "", to: "compare" });
    expect(verbIn("what if we charge 30")?.words).toBe("what if we charge 30");
  });
  it("hands anything else to an agent as said, first", () => {
    for (const said of ["why did sign-ups fall last week", "write to the three schools that asked", "I want landlords to pay for this"]) expect(read(said, ctx)[0]).toEqual({ is: "agent", words: said });
  });
  it("offers only what Cofork has", () => {
    expect(read("watch this", { ...ctx, acts: [{ id: "direct", label: "Ask" }] })[0]).toMatchObject({ is: "agent" });
  });
  it("starts a workspace from a sentence", () => {
    for (const said of ["a workspace for reaching schools", "new workspace: reaching schools", "make a workspace about reaching schools", "create a new workspace for reaching schools", "workspace for reaching schools."])
      expect(workspaceSaid(said)?.name).toBe("Reaching schools");
    expect(read("a workspace for reaching schools", ctx)[0]).toMatchObject({ is: "workspace" });
  });
  it("adds a kind of surface", () => {
    for (const [said, shows] of [["add a table", "compare"], ["new note", "document"], ["add a model", "model"], ["show me the agents", "run"], ["make a canvas", "canvas"]]) expect(read(said ?? "", ctx)[0]).toEqual({ is: "add", shows });
  });
  it("makes something of what's pasted", () => {
    expect(read("https://example.com/pricing", ctx)[0]).toEqual({ is: "preview", url: "https://example.com/pricing" });
    expect(read("www.example.com", ctx)[0]).toEqual({ is: "preview", url: "https://www.example.com" });
    expect(read("https://github.com/acme/rooms", ctx)[0]).toMatchObject({ is: "bring" });
    expect(read("Line one\nLine two", ctx)[0]).toMatchObject({ is: "note" });
  });
  it("lists everything after a slash", () => {
    expect(read("/", ctx).length).toBeGreaterThan(15);
    expect(read("/goal", ctx)).toEqual([{ is: "act", id: "goal", label: "Set a goal" }]);
  });
});

describe("addresses", () => {
  it("opens a business on a workspace, and anything else on its own", () => {
    expect(workspaceIn("#/in/acme")).toEqual({ space: "acme", id: null });
    expect(workspaceIn(hashOf("acme/workspace/pricing"))).toEqual({ space: "acme", id: "pricing" });
    expect(workspaceIn("#/in/acme/s/settings")).toEqual({ space: "acme", id: null });
    for (const h of ["#/", "#/map", "#/waiting", "#/in/acme?at=all", "#/in/acme?at=%2Fprices", "#/in/acme?at=idea%2F1"]) expect(workspaceIn(h)).toBeNull();
    expect(addressIn("#/in/acme?at=all")).toBe("acme");
  });
});
