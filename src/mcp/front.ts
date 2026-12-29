// `cofork mcp` as an agent's harness starts it, when Cofork runs from its source checkout: a front that
// stays up for the whole session and passes every message to a worker (`cofork mcp` with
// TRACT_MCP_WORKER=1) that runs the tools. When the code changes, a new worker starts beside the old
// one; once it answers, new calls go to it, the old one finishes what it had and stops, and the agent
// is told the tools changed (notifications/tools/list_changed) when their list did. So a change to
// Cofork's tools reaches an agent mid-session, without restarting Claude Code.
//
// Self-hosting: Cofork's code can break the very tools an agent would fix it with. A worker that
// can't start (a syntax error, a bad import) leaves the old one serving; with no old one, the front
// runs stage0, the last build trusted (scripts/stage0.ts), until the code changes again.
//
// Keep this file small and plain: it's the one part that doesn't reload.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, watch } from "node:fs";
import { join } from "node:path";

type Id = string | number;
type Message = { jsonrpc: "2.0"; id?: Id; method?: string; params?: unknown; result?: unknown; error?: unknown };

interface Worker {
  child: ChildProcess;
  source: string;
  // Calls the agent sent this worker that it hasn't answered.
  pending: Set<Id>;
  ready: boolean;
}

export interface FrontOptions {
  // The checkout whose code the worker runs, and whose src/ is watched.
  source: string;
  // The trusted build to fall back on, if it's there.
  stage0: string;
  // How long a new worker gets to answer before it counts as broken.
  startMs?: number;
  // Messages to the agent; stdout by default.
  write?: (line: string) => void;
  log?: (line: string) => void;
}

const OWN = "tract-front:";
const RELOADS = /\.(ts|html|json)$/;

export const startFront = (o: FrontOptions): { close: () => void } => {
  const write = o.write ?? ((line: string) => void process.stdout.write(`${line}\n`));
  const log = o.log ?? ((line: string) => void process.stderr.write(`cofork: ${line}\n`));
  const startMs = o.startMs ?? 20_000;
  let current: Worker | null = null;
  // The agent's initialize, replayed to each new worker.
  let hello: Message | null = null;
  // Whether the agent has had its answer to initialize; a broken first worker's error isn't one.
  let answered = false;
  let initialized = false;
  let toolsHash = "";
  // Calls that arrived while no worker was ready.
  const queue: Message[] = [];
  const owners = new Map<Id, Worker>();
  // What each of the agent's calls asked, to know a tools/list answer when it passes.
  const asked = new Map<Id, string>();
  let own = 0;
  const waiting = new Map<string, (m: Message) => void>();
  let closed = false;

  const send = (w: Worker, m: Message) => w.child.stdin?.write(`${JSON.stringify(m)}\n`);
  const ask = (w: Worker, method: string, params?: unknown): Promise<Message> =>
    new Promise((resolve) => {
      const id = `${OWN}${++own}`;
      waiting.set(id, resolve);
      send(w, { jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) });
    });

  const forward = (w: Worker, m: Message) => {
    if (m.id !== undefined && m.method) {
      w.pending.add(m.id);
      owners.set(m.id, w);
      asked.set(m.id, m.method);
    }
    send(w, m);
  };

  // A worker stopped with calls unanswered: say so, so the agent can call again.
  const orphaned = (w: Worker) => {
    for (const id of w.pending) {
      owners.delete(id);
      write(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32603, message: "Cofork's tools restarted during this call. Call it again." } }));
    }
    w.pending.clear();
  };

  const spawnWorker = (source: string): Worker => {
    const child = spawn(process.execPath, [join(source, "bin", "tract.mjs"), "mcp"], { cwd: process.cwd(), env: { ...process.env, TRACT_MCP_WORKER: "1" }, stdio: ["pipe", "pipe", "inherit"] });
    const w: Worker = { child, source, pending: new Set(), ready: false };
    let buf = "";
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      buf += chunk;
      let nl = buf.indexOf("\n");
      while (nl !== -1) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        nl = buf.indexOf("\n");
        if (line.trim()) fromWorker(w, line);
      }
    });
    child.on("exit", () => {
      if (current === w) {
        current = null;
        orphaned(w);
        if (!closed) log("the tools stopped; starting them again");
        if (!closed) swap().catch(() => undefined);
      } else orphaned(w);
    });
    return w;
  };

  const fromWorker = (w: Worker, line: string) => {
    let m: Message;
    try {
      m = JSON.parse(line) as Message;
    } catch {
      return; // not a message: nothing an agent can read
    }
    if (typeof m.id === "string" && m.id.startsWith(OWN) && !m.method) {
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
      return;
    }
    if (m.id !== undefined && !m.method) {
      w.pending.delete(m.id);
      owners.delete(m.id);
      if (asked.get(m.id) === "tools/list" && !(m.result as { nextCursor?: string } | undefined)?.nextCursor) toolsHash = hashOf(m);
      asked.delete(m.id);
      if (hello && m.id === hello.id) {
        // The first worker can't even say hello: the code is broken, so the agent gets stage0's
        // answer instead of this error (swap, after the worker stops).
        if (m.error && !answered && w === current) {
          log(`the tools in ${w.source} couldn't start: ${JSON.stringify(m.error)}`);
          w.child.kill();
          return;
        }
        answered = true;
        canChange(m);
      }
      // An old worker with nothing left to finish stops.
      if (w !== current && !w.pending.size) w.child.kill();
    }
    write(JSON.stringify(m));
  };

  // The front says the tools can change, because now they can.
  const canChange = (m: Message) => {
    if (!m.result || typeof m.result !== "object") return;
    const r = m.result as { capabilities?: { tools?: Record<string, unknown> } };
    r.capabilities = { ...r.capabilities, tools: { ...r.capabilities?.tools, listChanged: true } };
  };

  const hashOf = (m: Message): string => createHash("sha256").update(JSON.stringify(m.result ?? m.error ?? null)).digest("hex");

  // Bring a worker up to where the agent is: initialized, and its tools listed. Before the agent
  // has said hello, a ping (the one call allowed before initialize) shows the worker is up, and the
  // agent's own initialize goes to it.
  const prime = async (w: Worker): Promise<string> => {
    if (!hello) {
      await ask(w, "ping");
      return "";
    }
    const r = await ask(w, "initialize", hello.params);
    if (r.error) throw new Error(`it refused to start: ${JSON.stringify(r.error)}`);
    // The agent is still waiting on its own hello (the worker it went to was broken): this is its answer.
    if (!answered) {
      answered = true;
      canChange(r);
      write(JSON.stringify({ ...r, id: hello.id }));
    }
    if (initialized) send(w, { jsonrpc: "2.0", method: "notifications/initialized" });
    return hashOf(await ask(w, "tools/list"));
  };

  let swapping: Promise<void> | null = null;
  let again = false;
  const swap = async (): Promise<void> => {
    if (swapping) {
      again = true;
      return swapping;
    }
    swapping = (async () => {
      const sources = [o.source, ...(existsSync(join(o.stage0, "bin", "tract.mjs")) && o.stage0 !== o.source ? [o.stage0] : [])];
      for (const source of sources) {
        // With a worker still serving, a broken one never replaces it: no falling back while it lives.
        if (source !== o.source && current) break;
        const w = spawnWorker(source);
        const died = new Promise<never>((_, no) => w.child.once("exit", () => no(new Error("it stopped while starting"))));
        const timeout = new Promise<never>((_, no) => setTimeout(() => no(new Error(`it didn't answer in ${startMs / 1000}s`)), startMs).unref());
        try {
          const hash = await Promise.race([prime(w), died, timeout]);
          const old = current;
          current = w;
          w.ready = true;
          if (old && !old.pending.size) old.child.kill();
          if (source !== o.source) log(`the tools in ${o.source} couldn't start, so stage0 (${source}) serves until the code changes`);
          if (hash && toolsHash && hash !== toolsHash && initialized) write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/tools/list_changed" }));
          if (hash) toolsHash = hash;
          for (const m of queue.splice(0)) forward(w, m);
          break;
        } catch (e) {
          w.child.kill();
          log(`the tools in ${source} couldn't start: ${e instanceof Error ? e.message : String(e)}${current ? "; the ones already running keep serving" : ""}`);
        }
      }
      // Nothing could start: the calls waiting get an answer instead of hanging.
      if (!current && hello && !answered) {
        answered = true;
        write(JSON.stringify({ jsonrpc: "2.0", id: hello.id, error: { code: -32603, message: "Cofork's tools couldn't start, and there's no stage0 to run instead (pnpm stage0 in Cofork's repo makes one)." } }));
      }
      if (!current)
        for (const m of queue.splice(0)) if (m.id !== undefined && m.method) write(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32603, message: "Cofork's tools couldn't start. They try again when the code changes." } }));
    })().finally(() => {
      swapping = null;
      if (again && !closed) {
        again = false;
        swap().catch(() => undefined);
      }
    });
    return swapping;
  };

  // From the agent.
  const fromAgent = (line: string) => {
    let m: Message;
    try {
      m = JSON.parse(line) as Message;
    } catch {
      return;
    }
    if (m.method === "initialize") hello = m;
    if (m.method === "notifications/initialized") initialized = true;
    // A cancellation goes to the worker running that call.
    const target = m.method === "notifications/cancelled" ? (owners.get((m.params as { requestId?: Id } | undefined)?.requestId ?? "") ?? current) : current;
    if (target?.ready) forward(target, m);
    else queue.push(m);
  };

  let buf = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => {
    buf += chunk;
    let nl = buf.indexOf("\n");
    while (nl !== -1) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      nl = buf.indexOf("\n");
      if (line.trim()) fromAgent(line);
    }
  });

  // The first worker answers the agent's own initialize, so it starts without one to replay.
  swap().catch(() => undefined);

  let timer: ReturnType<typeof setTimeout> | null = null;
  const watcher = watch(join(o.source, "src"), { recursive: true }, (_e, file) => {
    if (!file || !RELOADS.test(file) || /\.test\.ts$/.test(file)) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      swap().catch(() => undefined);
    }, 150);
  });

  const close = () => {
    if (closed) return;
    closed = true;
    watcher.close();
    current?.child.kill();
    for (const w of owners.values()) w.child.kill();
  };
  process.stdin.on("end", () => {
    close();
    process.exit(0);
  });
  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"] as const)
    process.on(sig, () => {
      close();
      process.exit(0);
    });
  return { close };
};
