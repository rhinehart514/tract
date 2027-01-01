// Starts a workspace's own process when somebody comes, and stops it when nobody has for a while. Each
// is held by Node to its own folder: it can't read another workspace, the gate's records or the rest of
// the computer, and it can't start a program (docs/hosted.md).

import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, openSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The word every request to a workspace's process carries, and the mark of one the gate asks for itself
// (its keys, everything as one file). Neither is ever taken from outside.
export const BOX_HEADER = "x-cofork-box";
export const ASKS_HEADER = "x-cofork-gate";
// Marks what came with a key and no sign-in. A person's own key signs their yes, so it works only beside a
// sign-in: signed out, what a browser still holds opens nothing.
export const KEYED_HEADER = "x-cofork-keyed";
const CELL = fileURLToPath(new URL("./cell.ts", import.meta.url));
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
// What it runs, and nothing else of ours.
const CODE = ["src", "dist", "node_modules", "package.json"];
// From Node 25 on, holding a process also takes the network from it, its own socket too. It's given back
// where that's so: what it may connect to is held by ./seal.ts, as it is on every version.
export const NET = process.allowedNodeEnvironmentFlags.has("--allow-net") ? ["--allow-net", "--disable-warning=ExperimentalWarning"] : [];

export interface Cell {
  socket: string;
  word: string;
  // Whoever is being answered holds it open, and lets go once.
  release(): void;
}
export interface Cells {
  open(id: string): Promise<Cell>;
  stop(id: string): Promise<void>;
  stopAll(): Promise<void>;
  awake(): string[];
}
interface Running {
  child: ChildProcess;
  socket: string;
  word: string;
  held: number;
  since: number;
  ready: Promise<void>;
  gone: Promise<void>;
  idle: ReturnType<typeof setTimeout> | null;
}

export const createCells = (boxOf: (id: string) => string, o: { idleMs?: number; most?: number; startMs?: number } = {}): Cells => {
  const idleMs = o.idleMs ?? 10 * 60_000;
  const most = o.most ?? 12;
  const running = new Map<string, Running>();
  const stopping = new Map<string, Promise<void>>();

  const start = (id: string): Running => {
    const box = realpathSync(boxOf(id));
    // Named fresh each time, so nobody can know where it listens.
    const socket = join(box, `${randomBytes(6).toString("hex")}.sock`);
    const word = randomBytes(24).toString("base64url");
    const log = openSync(join(box, "..", "box.log"), "a", 0o600);
    const reads = [...CODE.map((c) => join(ROOT, c)), box].map((p) => `--allow-fs-read=${p}`);
    const child = spawn(process.execPath, ["--permission", ...NET, ...reads, `--allow-fs-write=${box}`, "--max-old-space-size=512", CELL], {
      cwd: box,
      // Nothing of the gate's own surroundings goes in.
      env: { PATH: "", HOME: join(box, "home"), TMPDIR: join(box, "tmp"), XDG_DATA_HOME: join(box, "home"), XDG_STATE_HOME: join(box, "state"), XDG_CONFIG_HOME: join(box, "home"), TRACT_DB: join(box, "none.db"), TRACT_STORE: join(box, "store"), TRACT_FOLDER: join(box, "businesses"), COFORK_BOX: box, COFORK_SOCKET: socket, COFORK_WORD: word },
      stdio: ["ignore", log, log, "ipc"],
    });
    closeSync(log);
    const gone = new Promise<void>((r) => child.once("exit", () => r()));
    const ready = new Promise<void>((ok, no) => {
      const late = setTimeout(() => {
        child.kill("SIGKILL");
        no(new Error("It took too long to open."));
      }, o.startMs ?? 60_000);
      child.once("message", (m: { ready?: true; failed?: string }) => {
        clearTimeout(late);
        if (m.ready) ok();
        else no(new Error(m.failed ?? "It couldn't be opened."));
      });
      child.once("error", no);
      child.once("exit", () => {
        clearTimeout(late);
        no(new Error("It couldn't be opened."));
      });
    });
    ready.catch(() => undefined);
    const r: Running = { child, socket, word, held: 0, since: Date.now(), ready, gone, idle: null };
    child.once("exit", () => {
      if (r.idle) clearTimeout(r.idle);
      if (running.get(id) === r) running.delete(id);
    });
    return r;
  };

  const stop = (id: string): Promise<void> => {
    const r = running.get(id);
    if (!r) return stopping.get(id) ?? Promise.resolve();
    running.delete(id);
    if (r.idle) clearTimeout(r.idle);
    r.child.kill("SIGTERM");
    const hard = setTimeout(() => r.child.kill("SIGKILL"), 10_000);
    const done = r.gone.then(() => {
      clearTimeout(hard);
      stopping.delete(id);
    });
    stopping.set(id, done);
    return done;
  };

  return {
    async open(id) {
      // Two processes never have one workspace's data open.
      await stopping.get(id);
      let r = running.get(id);
      if (!r) {
        // Room for one more: whoever has been quiet longest goes to sleep.
        const quiet = [...running].filter(([, x]) => x.held === 0).sort((a, b) => a[1].since - b[1].since)[0];
        if (running.size >= most) {
          if (!quiet) throw new Error("Too many workspaces are open at once. Try again in a minute.");
          stop(quiet[0]).catch(() => undefined);
        }
        running.set(id, (r = start(id)));
      }
      const mine = r;
      mine.held++;
      if (mine.idle) clearTimeout(mine.idle);
      mine.idle = null;
      let free = false;
      const release = () => {
        if (free) return;
        free = true;
        mine.held--;
        mine.since = Date.now();
        if (mine.held === 0 && running.get(id) === mine) {
          mine.idle = setTimeout(() => {
            stop(id).catch(() => undefined);
          }, idleMs).unref();
        }
      };
      try {
        await mine.ready;
      } catch (e) {
        release();
        throw e;
      }
      return { socket: mine.socket, word: mine.word, release };
    },
    stop,
    async stopAll() {
      await Promise.all([...running.keys()].map(stop));
    },
    awake: () => [...running.keys()],
  };
};
