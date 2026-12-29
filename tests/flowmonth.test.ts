// What a real month does to a flow (docs/specs/flows.md): two Coforks at once, one killed, answers that
// come early, drawings changed under things, an agent that won't start, and thousands of rows.

import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { localDay } from "../src/core/dates.ts";
import { readFlow, setOff, troubles } from "../src/core/flow.ts";
import { flowsOnce, morning } from "../src/env/engine.ts";
import { createEnv } from "../src/env/index.ts";
import { saidAt } from "../src/env/said.ts";
import { readSignals } from "../src/env/signals.ts";
import { stopItem } from "../src/env/wakes.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import { connectStore, stopHost } from "../src/shared/storehost.ts";
import { flowkit, LATER, type Kit } from "./flowkit.ts";

const STORY = `flowchart LR
  s(["signal: Someone signs up / waitlist"])
  w[["agent: Writer / write a hello / as they come / asks first"]]
  d["wait: Hear back, 3"]
  q{"if: Did they reply?"}
  yes["note: Talking"]
  no["note: Quiet"]
  s --> w
  w --> d
  d --> q
  q -->|"replied"| yes
  q -->|"otherwise"| no`;
const JUDGE = `flowchart LR
  s(["signal: Someone signs up / waitlist"])
  q{"if: What did they say?"}
  a["yes: Check it"]
  n["note: Leave it"]
  s --> q
  q -->|"asks about price"| a
  q -->|"otherwise"| n`;

let k: Kit;
beforeEach(async () => {
  k = await flowkit();
});
afterEach(async () => {
  await k.close();
});

const start = async (text: string, o: Record<string, unknown> = {}) => {
  await k.draw(text);
  await k.yes(await k.want(k.claude, "turn-on", { ...k.limits(text), ...o }, k.FLOW));
};
const again = async (text: string) => {
  await k.want(k.claude, "draw", { text }, k.FLOW);
  await k.turnOn(text);
};
const joins = (key: string, facts: Record<string, string> = {}) => k.say(k.claude, { is: "saw", from: "form", event: { sort: "waitlist", says: `Joined ${key}`, who: key, key, facts } });
const pass = async (runner: AgentRunner | null = null, at = Date.now() + 1000) => {
  const t = await flowsOnce(k.gtm, k.env, runner, at);
  expect(t.filter((x) => x.did === "failed")).toEqual([]);
  return t;
};
const only = async () => {
  const [i] = await k.gtm.flows.items("shop");
  if (!i) throw new Error("nothing on the way");
  return i;
};
const work = async () => {
  const w = (await k.list("wake")).find((x) => x.state?.id === "open");
  if (!w) throw new Error("no open wake");
  await k.want(k.claude, "take", {}, w.at);
  await k.want(k.claude, "hand-back", { says: "Wrote it", words: "Hello" }, w.at);
};
const sayYes = async () => {
  const [ask] = await k.gtm.statements.wants("shop", ["go-on"]);
  const t = await k.thing(saidAt("shop", ask?.seq ?? 0));
  await k.answer({ at: t.at, digest: t.waits?.digest ?? "" });
};

describe("a quiet pass", () => {
  it("tells no screen anything changed", async () => {
    await start(STORY);
    await joins("a");
    await pass();
    await pass();
    const heard: string[] = [];
    const stop = await k.gtm.store.changes((t) => heard.push(t));
    await pass();
    await pass();
    await new Promise((r) => setTimeout(r, 100));
    await stop();
    expect(heard).toEqual([]);
  });
});

describe("things that happen out of order", () => {
  it("doesn't wait days for an answer that came before the yes", async () => {
    await start(STORY);
    await joins("a");
    await pass();
    await work();
    await pass();
    const i = await only();
    await k.want(k.claude, "result", { ref: `f${i.id}`, kind: "reply", on: localDay(), source: "inbox" });
    await pass();
    await sayYes();
    await pass();
    const post = (await k.list("wake")).find((x) => x.state?.id === "post");
    await k.want(k.person, "posted", {}, post?.at);
    await pass();
    expect(await only()).toMatchObject({ state: "done", walker: { at: "yes" } });
  });
  it("asks the new question when the rules are redrawn while one is being judged", async () => {
    await start(JUDGE);
    await joins("a", { said: "what does it cost" });
    await pass();
    expect((await k.gtm.flows.wakes("shop", { state: ["open"] }))[0]?.ask).toEqual({ judge: ["asks about price"] });
    await again(JUDGE.replace("asks about price", "is in a hurry"));
    await pass();
    expect((await k.gtm.flows.wakes("shop", { state: ["open"] })).map((w) => w.ask)).toEqual([{ judge: ["is in a hurry"] }]);
  });
  it("doesn't ask for the same work again after being turned on again", async () => {
    await start(STORY);
    await joins("a");
    await pass();
    const i = await only();
    // Seen and said yes to, and Cofork closed before the next step.
    await k.gtm.flows.save(i, { state: "going", why: "You said yes.", walker: { ...i.walker, ready: true }, due: null });
    await again(STORY);
    await pass();
    expect(await only()).toMatchObject({ state: "waiting", walker: { at: "d" } });
  });
});

describe("a month of rows", () => {
  it("still moves the oldest one with thousands on the way after it", async () => {
    await start(STORY);
    await joins("a");
    await pass();
    const i = await only();
    await k.gtm.flows.save(i, { state: "waiting", why: "", walker: { ...i.walker, at: "d", since: 0 }, due: new Date(0).toISOString() });
    await k.gtm.store.run("insert into flow_items (space, flow, signal, sort, name, turn, state, walker, due_at) select 'shop', 'welcome', 'x' || g, 'waitlist', 'x', ?, 'waiting', ?, now() + interval '3 days' from generate_series(1, 2100) g", i.turn, JSON.stringify(setOff("d", {}, Date.now(), 1)));
    await pass();
    expect((await k.gtm.flows.item(i.id))?.state).toBe("done");
  });
  it("finds the new person behind thousands of stronger old ones", async () => {
    await k.gtm.store.run("insert into signals (product, kind, title, source_url, truth_version, strength, created_at) select 'shop', 'person', 'old ' || g, 'https://x.example/' || g, 'v', 90, '2026-01-01 00:00:00' from generate_series(1, 2100) g");
    await k.gtm.store.run("insert into signals (product, kind, title, source_url, truth_version, strength) values ('shop', 'person', 'the new one', 'https://x.example/new', 'v', 1)");
    expect((await readSignals(k.gtm, "shop")).some((s) => s.says === "the new one")).toBe(true);
  });
  it("keeps an old question in front of the person however much was asked and answered since", async () => {
    await k.draw(STORY);
    const asked = await k.want(k.claude, "turn-on", k.limits(STORY), k.FLOW);
    await k.gtm.store.run("insert into env_statements (space, id, key, name, speaks, is_a, body, day) select 'shop', 'm' || g, 'x', 'x', 'agent', 'want', json_build_object('id', 'm' || g, 'space', 'shop', 'is', 'want', 'act', 'draw', 'input', json_build_object('name', 'n', 'text', 'x'))::text, ? from generate_series(1, 2100) g", localDay());
    await k.gtm.store.run("insert into env_settled (want, yes, by_name, digest, state) select seq, 1, 'x', '', 'done' from env_statements where key = 'x'");
    expect((await k.list("waiting")).map((t) => t.at)).toContain(asked.was === "waiting" ? asked.at : "");
  }, 30_000);
});

describe("things that break", () => {
  it("gives the day's money back and carries on when the agent won't start", async () => {
    await start(STORY);
    await joins("a");
    await pass();
    const runner = { name: "Claude", run: () => Promise.reject(new Error("no such folder")), stop: () => undefined } as unknown as AgentRunner;
    await pass(runner);
    await pass(runner);
    expect((await k.gtm.budget.today()).held).toBe(0);
    await joins("b");
    await pass(runner);
    expect(await k.gtm.flows.items("shop")).toHaveLength(2);
  });
  it("stops one completely or not at all", async () => {
    await start(STORY);
    await joins("a");
    await pass();
    const off = vi.spyOn(k.gtm.flows, "callOff").mockRejectedValueOnce(new Error("killed"));
    await expect(stopItem(k.gtm, null, await only(), "It was turned off", "You")).rejects.toThrow("killed");
    off.mockRestore();
    expect((await only()).state).toBe("agent");
  });
  it("files no half an ask", async () => {
    await start(STORY);
    await joins("a");
    await pass();
    await work();
    const marked = vi.spyOn(k.gtm.flows, "asked").mockRejectedValueOnce(new Error("killed"));
    await flowsOnce(k.gtm, k.env, null, Date.now() + 1000);
    marked.mockRestore();
    expect(await k.gtm.statements.wants("shop", ["go-on"])).toEqual([]);
    await pass();
    expect((await k.gtm.flows.wakes("shop"))[0]?.want).not.toBeNull();
  });
});

describe("the drawing and the clock", () => {
  it("says when a second box starts on the same signal", () => {
    const two = `flowchart LR\n a(["signal: One / waitlist"])\n b(["signal: Two / waitlist"])\n n["note: Done"]\n a --> n\n b --> n`;
    expect(troubles(readFlow(two))).toEqual([expect.objectContaining({ box: "b", stops: false })]);
  });
  it("means 8 in the morning across a clock change and a month's end", () => {
    const was = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      for (const [from, to] of [["2027-03-13T09:00:00-05:00", "2027-03-14T08:00:00-04:00"], ["2026-10-31T09:00:00-04:00", "2026-11-01T08:00:00-05:00"], ["2027-01-31T09:00:00-05:00", "2027-02-01T08:00:00-05:00"]] as const)
        expect(morning(Date.parse(from))).toBe(Date.parse(to));
    } finally {
      if (was === undefined) delete process.env.TZ;
      else process.env.TZ = was;
    }
  });
});

describe("two Coforks on one store", () => {
  it("take and move everything once, even when one is killed in the middle", async () => {
    const root = mkdtempSync(join(tmpdir(), "tract-flow2-"));
    const dir = join(root, "tract.pg");
    const gtm = await createGtm(await connectStore(dir), () => Promise.resolve([]));
    try {
      cpSync(fileURLToPath(new URL("fixtures/strelva", import.meta.url)), join(root, "shop"), { recursive: true });
      const f = join(root, "shop", "strelva.tract");
      writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", "product: shop"));
      await gtm.truth.register(join(root, "shop"));
      const env = createEnv(gtm);
      const key = await makeKey();
      const person = await gtm.statements.speaker((await gtm.statements.addKey({ name: "You", is: "person", publicKey: key.public })).token);
      if (!person) throw new Error("no key");
      const say = async (from: typeof k.claude, s: Record<string, unknown>) => (await env.say([{ id: newId(), space: "shop", ...s }], from))[0];
      const text = `flowchart LR\n s(["signal: Someone signs up / waitlist"])\n w[["agent: Writer / write a hello / as they come / asks first"]]\n n["note: Done"]\n s --> w\n w --> n`;
      await say(k.claude, { is: "want", act: "draw", input: { name: "Welcome", text } });
      const r = await say(k.claude, { is: "want", act: "turn-on", on: k.FLOW, input: { text, a_day: 30, spend: 1, until: LATER } });
      if (r?.was !== "waiting") throw new Error(JSON.stringify(r));
      const a = { to: r.at, yes: true, digest: r.digest };
      await say(person, { is: "answer", ...a, signed: await signAnswer(key.key.privateKey, a) });
      for (let n = 0; n < 40; n++) await say(k.claude, { is: "saw", from: "form", event: { sort: "waitlist", says: `Joined ${n}`, key: `k${n}` } });

      const worker = (now: number, passes: number) => {
        const c = spawn(process.execPath, [fileURLToPath(new URL("flowworker.ts", import.meta.url)), dir, String(now), String(passes)]);
        let out = "";
        let err = "";
        c.stdout.on("data", (d: Buffer) => (out += d.toString()));
        c.stderr.on("data", (d: Buffer) => (err += d.toString()));
        const done = new Promise<{ out: string; err: string; code: number | null }>((ok) => c.on("close", (code) => ok({ out, err, code })));
        return { c, done };
      };
      // One is killed as soon as it has taken something in, wherever that leaves it.
      const now = Date.now() + 1000;
      const doomed = worker(now, 5);
      doomed.c.stdout.on("data", (d: Buffer) => d.toString().includes("took") && doomed.c.kill("SIGKILL"));
      await doomed.done;
      // Later than its hold on the product lasts.
      const both = await Promise.all([worker(now + 3 * 60_000, 3).done, worker(now + 3 * 60_000, 3).done]);
      for (const w of both) expect(w, w.err).toMatchObject({ code: 0 });
      expect(both.map((w) => w.out).join("")).not.toContain("failed");

      const items = await gtm.flows.items("shop");
      expect(items).toHaveLength(30);
      expect(new Set(items.map((i) => i.signal)).size).toBe(30);
      expect(items.every((i) => i.state === "agent")).toBe(true);
      const wakes = await gtm.flows.wakes("shop");
      expect(wakes.map((w) => w.item).sort((x, y) => x - y)).toEqual(items.map((i) => i.id).sort((x, y) => x - y));
      const moves = await gtm.flows.moves(items.map((i) => i.id));
      expect(new Set(moves.map((m) => `${m.item}:${m.step}`)).size).toBe(moves.length);
    } finally {
      await gtm.close();
      await stopHost(dir);
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});
