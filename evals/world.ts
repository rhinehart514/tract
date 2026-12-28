// A real Tract with made-up businesses in it, for the checks. In memory, thrown away after: it never
// reads the person's store, runs a paid agent or reaches the network.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createGtm, type Gtm } from "../src/app.ts";
import type { AgentRunner } from "../src/canvas/runner.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { buildServer } from "../src/mcp/server.ts";
import { newId } from "../src/protocol/client.ts";
import { makeKey, signAnswer } from "../src/protocol/sign.ts";
import type { Pack, Receipt } from "../src/protocol/types.ts";
import { createApp } from "../src/server/http.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("../tests/fixtures/strelva", import.meta.url));

export interface World {
  gtm: Gtm;
  env: Env;
  app: ReturnType<typeof createApp>;
  businesses: string[];
  dir(business: string): string;
  // What an agent's connection answers. Throws what the agent would read.
  tool<T = Record<string, unknown>>(name: string, args: Record<string, unknown>, connection?: string): Promise<T>;
  tools(): string[];
  agent(name: string): Speaker;
  person: Speaker;
  say(from: Speaker, s: Record<string, unknown>): Promise<Receipt>;
  yes(r: Receipt): Promise<Receipt>;
  // A person's yes to every payment waiting to be believed, as they would in the app.
  believe(business: string): Promise<void>;
  started: string[];
  close(): Promise<void>;
}

export const world = async (n = 1): Promise<World> => {
  const root = mkdtempSync(join(tmpdir(), "tract-evals-"));
  const gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  const businesses = Array.from({ length: n }, (_, i) => `business-${i + 1}`);
  const dir = (b: string) => join(root, b);
  for (const b of businesses) {
    cpSync(FIXTURE, dir(b), { recursive: true });
    const f = join(dir(b), "strelva.tract");
    writeFileSync(f, readFileSync(f, "utf8").replace("product: strelva", `product: ${b}`));
    await gtm.truth.register(dir(b));
  }
  const started: string[] = [];
  const runner = { name: "Test agent", run: async (r: { asked: string }) => void started.push(r.asked), stop: () => undefined } as unknown as AgentRunner;
  const env = createEnv(gtm, { runner: () => runner });
  const k = await makeKey();
  const token = (await gtm.statements.addKey({ name: "You", is: "person", publicKey: k.public })).token;
  const person = (await gtm.statements.speaker(token)) as Speaker;
  type Tool = { inputSchema?: { parse(a: unknown): unknown }; handler(a: unknown): Promise<{ isError?: boolean; content: { text: string }[]; structuredContent?: unknown }> };
  const connections = new Map<string, Record<string, Tool>>();
  const connect = (id: string) => {
    let t = connections.get(id);
    if (!t) connections.set(id, (t = (buildServer(gtm, { cwd: root }) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools));
    return t;
  };
  const say: World["say"] = async (from, s) => {
    const [r] = await env.say([{ id: newId(), ...s }], from);
    if (!r) throw new Error("no receipt");
    return r;
  };
  const w: World = {
    gtm, env, businesses, dir, person, started, say,
    app: createApp(gtm),
    tools: () => Object.keys(connect("a")),
    async tool<T>(name: string, args: Record<string, unknown>, connection = "a") {
      const t = connect(connection)[name];
      if (!t) throw new Error(`There's no tool ${name}.`);
      // As a real connection does: checked, and what was left out filled in.
      const r = await t.handler(t.inputSchema ? t.inputSchema.parse(args) : args);
      const words = r.content[0]?.text ?? "";
      if (r.isError) throw new Error(words);
      if (r.structuredContent) return r.structuredContent as T;
      try {
        return JSON.parse(words) as T;
      } catch {
        return words as T;
      }
    },
    agent: (name) => ({ key: `eval:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null }),
    async yes(r) {
      if (r.was !== "waiting") throw new Error(`Nothing to say yes to: ${JSON.stringify(r)}`);
      const a = { to: r.at, yes: true, digest: r.digest };
      return say(person, { space: r.at.split("/")[0] ?? "", is: "answer", ...a, signed: await signAnswer(k.key.privateKey, a) });
    },
    async believe(b) {
      for (const t of (await env.look({ at: b, kind: "waiting" }, person)).groups[0]?.things ?? []) if (t.asks?.act === "result" && t.waits) await w.yes({ id: "", was: "waiting", at: t.at, plan: t.waits.plan, digest: t.waits.digest });
    },
    async close() {
      await gtm.close();
      rmSync(root, { recursive: true, force: true });
    },
  };
  return w;
};

export const pack = (id: string, more: Partial<Pack>): Pack => ({ id, version: "1", name: id, says: "A capability made by someone else.", ...more });
export const addPack = async (w: World, by: Speaker, p: Pack, judge = false): Promise<void> => {
  const r = await w.yes(await w.say(by, { space: "~", is: "want", act: "pack", input: { pack: p, judge } }));
  if (r.was !== "done") throw new Error(`The pack didn't go in: ${JSON.stringify(r)}`);
};
