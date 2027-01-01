// The next change a flow needs, drawn before anyone asks (src/core/ahead.ts, docs/adr/0059): only from
// what was counted, never offered twice, and never running until a person says yes.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aheadOf } from "../src/core/ahead.ts";
import { addDays, localDay } from "../src/core/dates.ts";
import { boxAt, outs, readFlow, setOff, troubles } from "../src/core/flow.ts";
import type { Move } from "../src/core/moves.ts";
import { newId } from "../src/protocol/client.ts";
import { signAnswer } from "../src/protocol/sign.ts";
import type { Thing } from "../src/protocol/types.ts";
import { flowkit, type Kit } from "./flowkit.ts";

const flow = (...lines: string[]): string => ["flowchart LR", ...lines.map((l) => `  ${l}`)].join("\n");
const MAIL = flow(
  's(["signal: Someone asked / asked"])', 'a[["agent: Writer / Write two lines / as they come / asks first"]]', 'w["wait: Hear back, 4"]', 'q{"if: Did they reply?"}', 'y["note: Talk"]', 'l["note: Leave it"]',
  "s --> a", "a --> w", "w --> q", 'q -->|"replied"| y', 'q -->|"otherwise"| l', "%% at a 40 80",
);
const LEAK = { box: "q", lost: 30, of: 40 };
const good = (text: string) => troubles(readFlow(text)).filter((t) => t.stops);

describe("what the counts ask for", () => {
  it("writes once more to whoever went quiet, and leaves the rest of the drawing alone", () => {
    const a = aheadOf(MAIL, LEAK);
    expect(a).toMatchObject({ id: "nudge", was: MAIL, adds: ["agent"], drops: [], why: "30 of 40 never answered, and nobody wrote to them twice." });
    expect(a?.says).toContain("4 days later");
    const f = readFlow(a?.text ?? "");
    expect(good(a?.text ?? "")).toEqual([]);
    // It goes back round to the same wait, and the second time it stops.
    expect(outs(f, "agent")[0]?.b).toBe("w");
    expect(outs(f, "q").map((l) => [l.b, l.rule])).toEqual([["y", "replied"], ["l", "tries over 1"], ["agent", "otherwise"]]);
    expect(boxAt(f, "agent")?.asks).toBe(true);
    expect(a?.text).toContain("%% at a 40 80");
  });

  it("offers the next one when the first is there already, or was said no to", () => {
    const once = aheadOf(MAIL, LEAK)?.text ?? "";
    for (const next of [aheadOf(once, LEAK), aheadOf(MAIL, LEAK, ["nudge"])]) {
      expect(next).toMatchObject({ id: "rival" });
      expect(next?.adds).toHaveLength(2);
      expect(good(next?.text ?? "")).toEqual([]);
      const f = readFlow(next?.text ?? "");
      const split = f.boxes.find((b) => b.kind === "split");
      expect(outs(f, "s").map((l) => l.b)).toEqual([split?.id]);
      expect(outs(f, split?.id ?? "").map((l) => l.b)).toContain("a");
    }
    const both = aheadOf(once, LEAK)?.text ?? "";
    expect(aheadOf(both, LEAK)).toBeNull();
    expect(aheadOf(MAIL, LEAK, ["nudge", "rival"])).toBeNull();
  });

  it("says what stopping means in the words of what was asked", () => {
    expect(aheadOf(MAIL.replace('"replied"', '"paid"'), LEAK)?.why).toContain("30 of 40 didn't pay");
    expect(aheadOf(MAIL.replace('"replied"', '"asks about price"'), LEAK)?.why).toContain("stopped at “Did they reply?”");
  });

  it("has nothing to say where nobody was written to, or where it can't read", () => {
    expect(aheadOf(flow('s(["signal: S / asked"])', 'q{"if: Big?"}', 'y["note: Y"]', 'l["note: L"]', "s --> q", 'q -->|"rooms over 10"| y', 'q -->|"otherwise"| l'), LEAK)).toBeNull();
    expect(aheadOf("nonsense", LEAK)).toBeNull();
    expect(aheadOf(MAIL, { ...LEAK, box: "w" })).toBeNull();
  });
});

describe("offered, said yes to, said no to", () => {
  let k: Kit;
  beforeEach(async () => (k = await flowkit()));
  afterEach(() => k.close());
  const UNTIL = addDays(localDay(), 20);
  const yes = async (r: { at: string; digest?: string | null }) => {
    const a = { to: r.at, yes: true, digest: r.digest ?? "" };
    return k.say(k.person, { space: "shop", is: "answer", ...a, signed: await signAnswer(k.key, a) });
  };
  const moves = async () => ((await k.look({ at: "", kind: "next", limit: 200 }, k.person)).groups[0]?.things ?? []).map((t: Thing) => t.data as unknown as Move).filter((m) => m.kind === "flow");
  const press = async (m: Move | undefined) => {
    for (const p of m?.press ?? []) {
      if (p.is !== "want") throw new Error("not a want");
      const r = await k.say(k.claude, { space: p.space, is: "want", act: p.act, ...(p.on ? { on: p.on } : {}), input: p.input });
      if (r.was === "waiting") await yes(r);
      else if (r.was !== "done") throw new Error(JSON.stringify(r));
    }
  };
  const gone = async (n: number, replied: number) => {
    for (let i = 0; i < n; i++) {
      const at = i < replied ? "y" : "l";
      const visits = { s: 1, a: 1, w: 1, q: 1, [at]: 1 };
      const walker = { ...setOff("s", {}, Date.now(), 1), at, visits, took: ["s>a", "a>w", "w>q", `q>${at}`] };
      const made = await k.gtm.flows.start({ space: "shop", flow: "mail", signal: `event-${newId()}`, sort: "asked", name: "Someone asked", turn: 1, walker });
      if (made) await k.gtm.flows.save(made, { state: "done", why: "", walker, due: null });
      if (made && i < replied) await k.gtm.outcomes.record({ product: "shop", ref: `f${made.id}`, asset: null, kind: "reply", observedAt: localDay(), source: "mail", sourceRef: newId(), createdBy: "you" });
    }
  };
  beforeEach(async () => {
    await k.want(k.claude, "draw", { name: "mail", text: MAIL });
    await press({ press: [{ is: "want", space: "shop", act: "turn-on", on: "shop/flow/mail", input: { text: MAIL, a_day: 20, spend: 5, until: UNTIL } }] } as unknown as Move);
  });

  it("arrives drawn with its reason, and one yes draws it and keeps the same limits", async () => {
    expect(await moves()).toEqual([]);
    await gone(40, 10);
    const [m] = await moves();
    expect(m).toMatchObject({ label: "Yes, run it", cost: { usd: 0 }, change: { id: "nudge", at: "shop/flow/mail", was: MAIL, adds: ["agent"] } });
    expect(m?.press).toMatchObject([{ act: "draw" }, { act: "turn-on", input: { a_day: 20, spend: 5, until: UNTIL } }]);
    await press(m);
    const t = (await k.look({ at: "shop/flow/mail" }, k.person)).thing;
    expect(t?.state?.id).toBe("on");
    expect(t?.values?.find((v) => v.id === "on-text")?.value).toBe(m?.change?.text);
    // What went through the old drawing says nothing about the new one.
    expect(await moves()).toEqual([]);
  });

  it("isn't offered again after a no: the next one is, then nothing", async () => {
    await gone(40, 10);
    for (const idea of ["nudge", "rival"]) {
      expect((await moves())[0]?.change?.id).toBe(idea);
      // An agent saying no for them waits like anything else.
      const r = await k.want(k.claude, "pass", { idea }, "shop/flow/mail");
      expect(r.was).toBe("waiting");
      if (r.was === "waiting") await yes(r);
    }
    expect(await moves()).toEqual([]);
  });

  it("says when a change was drawn and the old one is still running", async () => {
    const next = MAIL.replace("Write two lines", "Write one line");
    await k.want(k.claude, "draw", { text: next }, "shop/flow/mail");
    const [m] = await moves();
    expect(m).toMatchObject({ label: "Yes, run it", change: { id: "changed", was: MAIL, text: next }, press: [{ act: "turn-on", input: { text: next, until: UNTIL } }] });
    await press(m);
    expect(await moves()).toEqual([]);
  });

  it("keeps a no to one redraw to that redraw, and a box moved isn't a change", async () => {
    const redraw = (job: string) => k.want(k.claude, "draw", { text: MAIL.replace("Write two lines", job) }, "shop/flow/mail");
    await redraw("Write one line");
    const r = await k.want(k.claude, "pass", { idea: "changed" }, "shop/flow/mail");
    if (r.was === "waiting") await yes(r);
    expect(await moves()).toEqual([]);
    await k.want(k.claude, "draw", { text: MAIL.replace("Write two lines", "Write one line").replace("at a 40 80", "at a 90 80") }, "shop/flow/mail");
    expect(await moves()).toEqual([]);
    await redraw("Write a whole letter");
    expect((await moves())[0]?.change?.id).toBe("changed");
    await k.want(k.claude, "draw", { text: MAIL.replace("at a 40 80", "at a 90 80") }, "shop/flow/mail");
    expect(await moves()).toEqual([]);
  });

  it("waits for enough people before it says anything", async () => {
    await gone(8, 0);
    expect(await moves()).toEqual([]);
  });
});
