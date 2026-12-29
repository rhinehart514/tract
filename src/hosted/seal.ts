// What a hosted workspace's own process can't reach (docs/hosted.md). Node holds it to its folder and
// starts no programs (`--permission`, ./cells.ts). Three things are put right here:
//   - asking whether a file outside is there answers no, not a refusal;
//   - asking for a program (git, gh, claude) answers as it does on a computer that hasn't got it, which
//     everything that calls one already handles, rather than a refusal nothing expects;
//   - it connects only to the public web. Links come from agents and from pages, and the machines beside
//     this one, and whatever they'd answer, are nobody's to read. Every connection passes through here,
//     and the address that was checked is the one connected to.

import children, { type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import files from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { isIP, Socket } from "node:net";
import { PassThrough } from "node:stream";
import { promisify } from "node:util";
import { isPublic, publicOnly } from "../signal/quotes.ts";

const missing = (cmd: string) => Object.assign(new Error(`spawn ${cmd} ENOENT`), { code: "ENOENT", errno: -2, syscall: `spawn ${cmd}`, path: cmd });
const last = (args: unknown[]): ((e: Error, out: string, err: string) => void) | null => ((f) => (typeof f === "function" ? (f as (e: Error, out: string, err: string) => void) : null))(args.at(-1));

const nobody = (cmd: string): ChildProcess => {
  const c = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), pid: undefined, exitCode: null, killed: false, kill: () => false, ref: () => undefined, unref: () => undefined });
  c.stdout.end();
  c.stderr.end();
  process.nextTick(() => c.emit("error", missing(cmd)));
  return c as unknown as ChildProcess;
};
const noPrograms = (): void => {
  const run = (cmd: string, ...args: unknown[]) => {
    const c = nobody(cmd);
    c.once("error", (e) => last(args)?.(e, "", ""));
    return c;
  };
  const failed = async (cmd: string) => {
    throw missing(cmd);
  };
  const sync = (cmd: string) => ({ pid: 0, output: [null, "", ""], stdout: "", stderr: "", status: null, signal: null, error: missing(cmd) });
  const thrown = (cmd: string) => {
    throw missing(cmd);
  };
  Object.assign(children, {
    spawn: nobody, fork: nobody, spawnSync: sync, execFileSync: thrown, execSync: thrown,
    execFile: Object.assign(run, { [promisify.custom]: failed }),
    exec: Object.assign((cmd: string, ...args: unknown[]) => run(cmd, ...args), { [promisify.custom]: failed }),
  });
};

type To = { host?: string; path?: string; lookup?: unknown };
const publicWebOnly = (): void => {
  const connect = Reflect.get(Socket.prototype, "connect") as (...args: unknown[]) => Socket;
  const refuse = (s: Socket): Socket => s.destroy(Object.assign(new Error("it isn't on the public web"), { code: "EPRIVATE" }));
  Socket.prototype.connect = function (this: Socket, ...args: unknown[]): Socket {
    // Node's own callers hand over [options, callback] already read; everyone else, options or a port and a host.
    const first = Array.isArray(args[0]) ? (args[0][0] as unknown) : args[0];
    if (typeof first !== "object" || first === null) return refuse(this);
    const to = first as To;
    const host = to.host?.replace(/^\[|\]$/g, "");
    if (to.path || !host || (isIP(host) && !isPublic(host))) return refuse(this);
    to.lookup = publicOnly;
    return connect.apply(this, args);
  };
};

const nothingOutside = (): void => {
  const there = files.existsSync;
  files.existsSync = (path) => {
    try {
      return there(path);
    } catch {
      return false;
    }
  };
  // Asked the other way: what's there, or nothing if it isn't.
  const wrapped = (ask: typeof files.statSync) =>
    Object.assign((...args: Parameters<typeof files.statSync>) => {
      try {
        return ask(...args);
      } catch (e) {
        if (args[1]?.throwIfNoEntry === false && (e as NodeJS.ErrnoException).code === "ERR_ACCESS_DENIED") return undefined;
        throw e;
      }
    }, ask);
  Object.assign(files, { statSync: wrapped(files.statSync), lstatSync: wrapped(files.lstatSync) });
};

export const seal = (): void => {
  nothingOutside();
  noPrograms();
  publicWebOnly();
  syncBuiltinESMExports();
};
