// Coding agents at work on this computer, as their own tools list them: Claude Code's `claude agents`, and
// T3 Code's `t3 thread list`. Both only read, and neither needs a setting changed. What they say is whether
// each one is running, idle or waiting for the person. What it's working on isn't in there, and isn't
// guessed here. A tool with no list (Codex in a terminal) can't be seen at all.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { onPath } from "./capabilities.ts";

export type Doing = "running" | "idle" | "waiting";
export interface Session {
  // "claude:<its session>" or "t3:<its thread>": the same word its own connection to Tract goes by (../mcp/thread.ts).
  ids: string[];
  // Whose agent it is, and the app it runs in when that's another.
  agent: string;
  app: string;
  title: string;
  doing: Doing;
  // The folder it works in.
  dir: string;
  branch: string;
  since: string;
  // Where a person opens it, when its tool has an address for that.
  open: string;
}
export interface Seen {
  sessions: Session[];
  // The tools whose list could be read, and those that are here and didn't answer.
  read: string[];
  silent: string[];
}

export type Run = (program: string, args: string[], cwd?: string) => Promise<string | null>;
const run: Run = (program, args, cwd) =>
  new Promise((done) => {
    // Nothing is typed into it, and a tool that hangs is left behind.
    const child = execFile(program, args, { encoding: "utf8", timeout: 6_000, maxBuffer: 16 * 1024 * 1024, ...(cwd ? { cwd } : {}) }, (e, out) => done(e ? null : out));
    child.stdin?.end();
  });
const listIn = (text: string | null): Record<string, unknown>[] | null => {
  if (text === null) return null;
  try {
    const v = JSON.parse(text) as unknown;
    return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : null;
  } catch {
    return null;
  }
};
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const when = (v: unknown): string => {
  const d = typeof v === "number" || typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : "";
};

const claudeDoing = (s: Record<string, unknown>): Doing | null => {
  const [status, state] = [text(s.status), text(s.state)];
  if (status === "waiting" || /^(blocked|waiting|needs)/.test(state)) return "waiting";
  if (/^(done|completed|failed|stopped|cancell?ed|exited)$/.test(state)) return null;
  return status === "busy" || /^(running|working|busy|starting|queued)$/.test(state) ? "running" : "idle";
};
export const claudeSessions = (list: readonly Record<string, unknown>[]): Session[] =>
  list.flatMap((s) => {
    const [id, dir, doing] = [text(s.sessionId) || text(s.id), text(s.cwd), claudeDoing(s)];
    return id && dir && doing ? [{ ids: [`claude:${id}`], agent: "Claude Code", app: "", title: text(s.name), doing, dir, branch: "", since: when(s.startedAt), open: "" }] : [];
  });

const AGENTS: [RegExp, string][] = [[/claude/i, "Claude Code"], [/codex/i, "Codex"], [/cursor/i, "Cursor"], [/gemini/i, "Gemini"], [/grok/i, "Grok"], [/opencode/i, "OpenCode"]];
const agentIn = (provider: string): string => AGENTS.find(([is]) => is.test(provider))?.[1] ?? "An agent";
// A finished thread still on the list is one the person can go on with, for as long as they'd remember it.
const REMEMBERED = 12 * 3_600_000;
const t3Doing = (t: Record<string, unknown>, now: number): Doing | null => {
  if (t.settled === true || t.snoozed === true || t.archived === true) return null;
  if (t.waitingForInput === true) return "waiting";
  const status = text(t.status);
  // Waiting for a helper it started isn't waiting for the person.
  if (/^(running|waiting|queued|starting|in_?progress)$/.test(status)) return "running";
  return now - Date.parse(text(t.updatedAt)) < REMEMBERED ? "idle" : null;
};
export const t3Threads = (list: readonly Record<string, unknown>[], now: number): (Omit<Session, "dir" | "branch"> & { thread: string })[] =>
  list.flatMap((t) => {
    const [id, doing] = [text(t.threadId), t3Doing(t, now)];
    return id && doing ? [{ thread: id, ids: [`t3:${id}`], agent: agentIn(text(t.providerInstanceId) || text(t.model)), app: "T3 Code", title: text(t.title), doing, since: when(t.updatedAt), open: text(t.link) }] : [];
  });

// One session can be on both lists, when T3 Code started the Claude Code. T3 Code knows more about its own,
// so it's kept under that, with both its names.
export const merged = (claude: readonly Session[], t3: readonly Session[]): Session[] => {
  const left = [...claude];
  const one = (t: Session, like: (a: Session, b: Session) => boolean): Session | undefined => {
    const near = (x: Session) => x.agent === "Claude Code" && resolve(x.dir) === resolve(t.dir) && like(x, t);
    const same = left.filter(near);
    return same.length === 1 && t3.filter(near).length === 1 ? same[0] : undefined;
  };
  const pair = (rows: readonly Session[], like: (a: Session, b: Session) => boolean) =>
    rows.map((t) => {
      const c = t.agent === "Claude Code" && t.ids.length === 1 ? one(t, like) : undefined;
      if (!c) return t;
      left.splice(left.indexOf(c), 1);
      return { ...t, ids: [...t.ids, ...c.ids] };
    });
  // T3 Code gives the Claude Code it starts the thread's own title, so that tells two in one folder apart.
  const named = pair(t3, (a, b) => a.title !== "" && a.title === b.title);
  // A thread can be renamed since. One of each left in a folder, both saying the same about what they're doing, is the same one.
  const out = pair(named, (a, b) => a.doing === b.doing);
  return [...out, ...left];
};

const t3Program = (): string | null => {
  const said = process.env.TRACT_T3?.trim() || process.env.T3CODE_CLI_PATH?.trim();
  if (said) return existsSync(said) ? said : null;
  const own = join(homedir(), ".t3", "bin", "t3");
  return onPath("t3") ?? (existsSync(own) ? own : null);
};
const claudeProgram = (): string | null => {
  const said = process.env.TRACT_CLAUDE?.trim();
  return said ? (existsSync(said) ? said : onPath(said)) : onPath("claude");
};

const FRESH = 2_500;
export type Sessions = (repo: string) => Promise<Seen>;
// TRACT_SESSIONS=off: no other program is asked anything, for a copy that should keep to itself.
export const createSessions = (o: { run?: Run; claude?: string | null; t3?: string | null; now?: () => number; off?: boolean } = {}): Sessions => {
  const ask = o.run ?? run;
  const now = o.now ?? Date.now;
  const off = o.off ?? process.env.TRACT_SESSIONS === "off";
  const once = <T>(work: () => Promise<T>) => {
    let held: { at: number; v: Promise<T>; last?: T } | null = null;
    return (): Promise<T> => {
      if (held && now() - held.at < FRESH) return held.last === undefined ? held.v : Promise.resolve(held.last);
      const e: { at: number; v: Promise<T>; last?: T } = { at: now(), v: work(), ...(held?.last === undefined ? {} : { last: held.last }) };
      held = e;
      e.v.then((v) => (e.last = v), () => undefined);
      return e.last === undefined ? e.v : Promise.resolve(e.last);
    };
  };
  const claude = once(async () => {
    const bin = o.claude === undefined ? claudeProgram() : o.claude;
    return bin ? { here: true, list: listIn(await ask(bin, ["agents", "--json"])) } : { here: false, list: null };
  });
  // A thread's folder never changes once it's made, so each is asked about once.
  const places = new Map<string, Promise<{ dir: string; branch: string } | null>>();
  const placeOf = (bin: string, repo: string, thread: string) => {
    const had = places.get(thread);
    if (had) return had;
    const p = ask(bin, ["thread", "show", thread, "--messages", "1", "--json"], repo).then((out) => {
      try {
        const t = (JSON.parse(out ?? "") as { thread?: { worktreePath?: unknown; branch?: unknown } }).thread;
        return t ? { dir: text(t.worktreePath) || repo, branch: text(t.branch) } : null;
      } catch {
        return null;
      }
    });
    places.set(thread, p);
    p.then((v) => v === null && places.delete(thread), () => places.delete(thread));
    for (const k of places.keys()) if (places.size > 200) places.delete(k);
    return p;
  };
  const byRepo = new Map<string, () => Promise<{ here: boolean; list: Session[] | null }>>();
  const t3 = (repo: string) => {
    const had = byRepo.get(repo) ?? once(async () => {
      const bin = o.t3 === undefined ? t3Program() : o.t3;
      if (!bin) return { here: false, list: null };
      // It answers with an error for a folder it has no project for, which only means it has nothing there.
      const list = listIn(await ask(bin, ["thread", "list", "--project", repo, "--json"], repo));
      if (!list) return { here: true, list: null };
      const threads = t3Threads(list, now()).slice(0, 12);
      const at = await Promise.all(threads.map((t) => placeOf(bin, repo, t.thread)));
      return { here: true, list: threads.map((t, i): Session => ({ ids: t.ids, agent: t.agent, app: t.app, title: t.title, doing: t.doing, since: t.since, open: t.open, dir: at[i]?.dir ?? repo, branch: at[i]?.branch ?? "" })) };
    });
    byRepo.set(repo, had);
    return had();
  };
  return async (repo) => {
    if (off) return { sessions: [], read: [], silent: [] };
    const [c, t] = await Promise.all([claude(), t3(repo)]);
    return {
      sessions: merged(claudeSessions(c.list ?? []), t.list ?? []),
      read: [...(c.list ? ["Claude Code"] : []), ...(t.list ? ["T3 Code"] : [])],
      silent: [...(c.here && !c.list ? ["Claude Code"] : [])],
    };
  };
};
