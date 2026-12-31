// The pure parts of the workspace screen: changes made before the server has them, what a hand on a
// card means, whose name shows on it, and how the one input reads a sentence.

import { afterEach, describe, expect, it, vi } from "vitest";
import { firstWorkspace, type Op, type Workspace } from "../src/core/workspace.ts";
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
