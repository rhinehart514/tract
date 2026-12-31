// One process owns the PGlite folder; everyone else goes through it.
//
// PGlite is one Postgres backend inside one process: two processes opening the same folder would
// corrupt it. The app's server, the CLI, `tract mcp` (one per agent session) and the commit hook
// all read and write, often at once. So the first one that needs the store starts a small host in
// the background that owns the folder; every process, the first included, talks to it over a
// local socket. The host stops on its own a while after the last process lets go, and the next
// one starts it again. Whether the app is open or not, there is exactly one owner.
//
// Statements are serial in PGlite, so a transaction one process holds keeps every other writer
// out until it ends, as SQLite's `begin immediate` did. A process that dies mid-transaction has
// it rolled back. Changes are pushed to whoever listens (the app's live feed), from Postgres's
// own notifications.
//
// The host takes a lock file beside the folder, so two hosts can never open it, and moves the old
// SQLite file's rows in (src/shared/import.ts) the first time, before anyone can connect.

import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { fileURLToPath } from "node:url";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import type { Row, Value, WorkspaceStore } from "../core/store.ts";
import { announce } from "./build.ts";
import { importSqlite, type ImportReport } from "./import.ts";
import { MIGRATIONS } from "./schema.ts";
import { createPGlite, defaultSqlitePath, defaultStorePath, migrate, PARSERS, StoreError, storeExists, toPg } from "./store.ts";
import { sharingReads } from "./reads.ts";

const HERE = fileURLToPath(import.meta.url);

// Unix sockets have a short path limit (104 bytes on macOS), so the socket lives in the temp
// folder under a name made from the store's folder.
export const socketOf = (dir: string): string => `${tmpdir().replace(/\/$/, "")}/tract-${createHash("sha256").update(resolve(dir)).digest("hex").slice(0, 16)}.sock`;
const lockOf = (dir: string): string => `${resolve(dir)}.lock`;
export const logOf = (dir: string): string => `${resolve(dir)}.log`;
// Where the folder's live host said it listens. The temp folder isn't the same for every process
// (a job started without TMPDIR gets /tmp), so a host is found by its own word, not by guessing: two
// processes that guessed differently each took the other's host for lost and stopped it.
const servingAt = (dir: string): string | null => {
  try {
    const pid = Number(readFileSync(lockOf(dir), "utf8").trim());
    if (!pid || !alive(pid)) return null;
    const mark = `[${pid}] serving `;
    const line = readFileSync(logOf(dir), "utf8").split("\n").findLast((l) => l.includes(mark));
    return line ? line.slice(line.lastIndexOf(" on ") + 4) : null;
  } catch {
    return null;
  }
};
const reachAt = (dir: string): string => servingAt(dir) ?? socketOf(dir);
export const importReportOf = (dir: string): string => `${resolve(dir)}.import.json`;

type Request =
  | { i: number; op: "q"; sql: string; p: Value[]; t?: number; m: "all" | "run" }
  | { i: number; op: "begin" }
  | { i: number; op: "end"; t: number; ok: boolean }
  | { i: number; op: "listen" }
  | { i: number; op: "info" }
  // Stop now (tests, before they delete a folder). Whoever is mid-transaction has it rolled back.
  | { i: number; op: "stop" };
type Sent = Request extends infer R ? (R extends { i: number } ? Omit<R, "i"> : never) : never;
type Reply = { i: number; r?: Row[]; n?: number; t?: number; info?: HostInfo; e?: { message: string; code: string } } | { ev: "change"; table: string } | { ev: "closing" };

export interface HostInfo {
  dir: string;
  pid: number;
  started: string;
  imported: ImportReport | null;
  // The newest migration this host's code knows: a host started by older code knows fewer.
  schema: number;
}

const SCHEMA = MIGRATIONS.at(-1)?.version ?? 0;

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

// The folder is ours, or someone else's that is still running.
const takeLock = (lock: string): boolean => {
  for (let tries = 0; tries < 3; tries++) {
    try {
      const fd = openSync(lock, "wx");
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const pid = Number(readFileSync(lock, "utf8").trim());
      if (pid && pid !== process.pid && alive(pid)) return false;
      // Left by a host that died: take it over.
      rmSync(lock, { force: true });
    }
  }
  return false;
};
// A host that holds the lock but lost its socket: it said it was serving, it's still running, and the
// socket file is gone (a temp-folder sweep, or someone deleting it). Nobody can reach it, so it would
// keep every process waiting until it idles out, which it never does while the app holds it open.
// Only a host we can name as one (its log line and its command) is ever stopped.
const orphanOf = (dir: string): number | null => {
  try {
    const pid = Number(readFileSync(lockOf(dir), "utf8").trim());
    if (!pid || pid === process.pid || !alive(pid)) return null;
    const at = servingAt(dir);
    if (!at || existsSync(at)) return null;
    const command = execFileSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
    return command.includes("storehost") && command.includes("--host") ? pid : null;
  } catch {
    return null;
  }
};
const stillOurs = (lock: string): boolean => {
  try {
    return Number(readFileSync(lock, "utf8").trim()) === process.pid;
  } catch {
    return false;
  }
};

const log = (dir: string, line: string): void => {
  try {
    writeFileSync(logOf(dir), `${new Date().toISOString()} [${process.pid}] ${line}\n`, { flag: "a" });
  } catch {
    // Nowhere to say it; the client's timeout says the host didn't come up.
  }
};

// First start: the old SQLite file's rows move into a new folder beside the real one, which only
// takes the real name once every row is in and counted. A failed import leaves no folder, so the
// next start tries again instead of starting empty.
const prepare = async (dir: string, sqlite: string): Promise<ImportReport | null> => {
  if (storeExists(dir)) return null;
  const staging = `${resolve(dir)}.importing`;
  rmSync(staging, { recursive: true, force: true });
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  if (!existsSync(sqlite)) return null;
  const pg = await createPGlite(staging);
  let report: ImportReport;
  let leftovers: Record<string, unknown[]>;
  try {
    await migrate(pg);
    ({ leftovers, ...report } = await importSqlite(pg, sqlite));
    // The yeses migration ran on an empty store, before these products arrived: mark them now, so the
    // approvals their files already hold are kept once, as from before (src/truth/yeses.ts).
    await pg.exec("insert into truth_yeses (product, kind, target, hash, via) select id, 'adopt', '', '', 'before' from products on conflict do nothing");
  } catch (e) {
    await pg.close();
    rmSync(staging, { recursive: true, force: true });
    throw e;
  }
  await pg.close();
  // Rows in tables Tract no longer uses aren't copied in, but they aren't left only in the old file either.
  if (Object.values(leftovers).some((rows) => rows.length)) writeFileSync(`${resolve(dir)}.leftovers.json`, JSON.stringify(leftovers, null, 2));
  renameSync(staging, dir);
  writeFileSync(importReportOf(dir), JSON.stringify(report, null, 2));
  return report;
};

// The old SQLite file (or its -wal) written after the move: an older Tract still running wrote
// there, and those writes aren't in Postgres. Null when nothing changed after the import.
export const sqliteChangedAfter = (report: ImportReport | null): string | null => {
  if (!report) return null;
  const at = Date.parse(report.at);
  const latest = Math.max(...[report.from, `${report.from}-wal`].map((f) => (existsSync(f) ? statSync(f).mtimeMs : 0)));
  return latest > at + 1000 ? new Date(latest).toISOString() : null;
};

const readReport = (dir: string): ImportReport | null => {
  try {
    return JSON.parse(readFileSync(importReportOf(dir), "utf8")) as ImportReport;
  } catch {
    return null;
  }
};

export interface Host {
  socket: string;
  info: HostInfo;
  close(): Promise<void>;
}

// Own the folder and serve it. Resolves null if another live host already owns it.
export const host = async (dir: string, o: { sqlite?: string; idleMs?: number } = {}): Promise<Host | null> => {
  mkdirSync(dirname(resolve(dir)), { recursive: true });
  const lock = lockOf(dir);
  if (!takeLock(lock)) {
    const orphan = orphanOf(dir);
    if (orphan === null) return null;
    log(dir, `host ${orphan} lost its socket; stopping it so this one can serve`);
    process.kill(orphan, "SIGTERM");
    const until = Date.now() + 10_000;
    while (alive(orphan) && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
    if (alive(orphan)) process.kill(orphan, "SIGKILL");
    if (!takeLock(lock)) return null;
  }
  // Two hosts that both found a dead host's lock: the last writer holds it.
  await new Promise((r) => setTimeout(r, 30));
  if (!stillOurs(lock)) return null;

  let pg: PGlite;
  let imported: ImportReport | null;
  try {
    imported = await prepare(dir, o.sqlite ?? defaultSqlitePath());
    if (imported) log(dir, `moved ${Object.values(imported.tables).reduce((a, b) => a + b, 0)} rows from ${imported.from}; that file is untouched`);
    pg = await createPGlite(dir);
    await migrate(pg);
  } catch (e) {
    log(dir, `couldn't open the store: ${e instanceof Error ? e.message : String(e)}`);
    rmSync(lock, { force: true });
    throw e;
  }
  const info: HostInfo = { dir: resolve(dir), pid: process.pid, started: new Date().toISOString(), imported: imported ?? readReport(dir), schema: SCHEMA };
  const drift = sqliteChangedAfter(info.imported);
  if (drift) log(dir, `the old SQLite file was written at ${drift}, after the move: an older Tract may still be running, and those writes aren't in Postgres`);
  const path = socketOf(dir);
  rmSync(path, { force: true });

  const listeners = new Set<Socket>();
  const clients = new Set<Socket>();
  let idle: ReturnType<typeof setTimeout> | null = null;
  let closing: Promise<void> | null = null;
  const idleMs = o.idleMs ?? Number(process.env.TRACT_STORE_IDLE_MS ?? 5 * 60_000);

  const unlisten = await pg.listen("tract_changes", (table) => {
    const line = `${JSON.stringify({ ev: "change", table } satisfies Reply)}\n`;
    for (const s of listeners) s.write(line);
  });

  const server: Server = createServer((socket) => {
    // On its way out: nothing this socket sends is read, so the client sends it again to the next host.
    if (closing) {
      socket.end(`${JSON.stringify({ ev: "closing" } satisfies Reply)}\n`);
      return;
    }
    clients.add(socket);
    if (idle) clearTimeout(idle);
    idle = null;
    const txs = new Map<number, { tx: Transaction; end: (ok: boolean) => void; done: Promise<void> }>();
    let nextTx = 1;
    const reply = (r: Reply) => {
      if (!socket.destroyed) socket.write(`${JSON.stringify(r)}\n`);
    };
    const fail = (i: number, e: unknown) => {
      const err = e as { message?: string; code?: string };
      reply({ i, e: { message: err.message ?? String(e), code: err.code ?? "" } });
    };
    const handle = async (m: Request) => {
      try {
        if (m.op === "q") {
          const on = m.t ? txs.get(m.t)?.tx : pg;
          if (!on) throw new StoreError("That transaction has ended.");
          const res = await on.query<Row>(toPg(m.sql), m.p, { parsers: PARSERS });
          reply(m.m === "all" ? { i: m.i, r: res.rows } : { i: m.i, n: res.affectedRows ?? 0 });
        } else if (m.op === "begin") {
          const t = nextTx++;
          let started!: () => void;
          const ready = new Promise<void>((r) => (started = r));
          let end!: (ok: boolean) => void;
          const finish = new Promise<boolean>((r) => (end = r));
          const done: Promise<void> = pg.transaction(async (tx) => {
            txs.set(t, { tx, end, done });
            started();
            if (!(await finish)) await tx.rollback();
          });
          done.catch(() => undefined);
          await Promise.race([ready, done]);
          reply({ i: m.i, t });
        } else if (m.op === "end") {
          const open = txs.get(m.t);
          if (!open) throw new StoreError("That transaction has ended.");
          open.end(m.ok);
          try {
            await open.done;
          } finally {
            txs.delete(m.t);
          }
          reply({ i: m.i });
        } else if (m.op === "listen") {
          listeners.add(socket);
          reply({ i: m.i });
        } else if (m.op === "info") reply({ i: m.i, info });
        else if (m.op === "stop") {
          reply({ i: m.i });
          await close();
        }
      } catch (e) {
        fail(m.i, e);
      }
    };
    let buf = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      buf += chunk;
      let nl = buf.indexOf("\n");
      while (nl !== -1) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (line.trim()) handle(JSON.parse(line) as Request).catch(() => undefined);
        nl = buf.indexOf("\n");
      }
    });
    const gone = () => {
      if (!clients.delete(socket)) return;
      listeners.delete(socket);
      // A process that went away mid-transaction: nothing it started there is kept.
      for (const open of txs.values()) open.end(false);
      txs.clear();
      if (!clients.size && !closing) idle = setTimeout(closeQuietly, idleMs);
    };
    socket.on("close", gone);
    socket.on("error", gone);
  });

  // If the socket file goes (a temp-folder sweep), nobody can reach this host: close, so the next
  // process starts one that can be reached.
  const watch = setInterval(() => {
    if (closing || !server.listening || existsSync(path)) return;
    log(dir, "its socket was removed; closing so the next process starts a host it can reach");
    closeQuietly();
  }, Number(process.env.TRACT_STORE_WATCH_MS ?? 2000));
  watch.unref();

  const close = (): Promise<void> => {
    closing ??= (async () => {
      clearInterval(watch);
      if (idle) clearTimeout(idle);
      // Stop taking connections, end the ones open (their transactions roll back), then wait for both.
      const stopped = new Promise<void>((r) => server.close(() => r()));
      for (const s of clients) s.destroy();
      await stopped;
      await unlisten();
      await pg.close();
      rmSync(path, { force: true });
      if (stillOurs(lock)) rmSync(lock, { force: true });
      log(dir, "closed");
    })();
    return closing;
  };

  const closeQuietly = () => {
    close().catch(() => undefined);
  };

  await new Promise<void>((r, j) => {
    server.once("error", j);
    server.listen(path, () => r());
  });
  // Nobody connected yet: wait for the first like for any other.
  idle = setTimeout(closeQuietly, idleMs);
  log(dir, `serving ${info.dir} on ${path}`);
  return { socket: path, info, close };
};

// ---------------------------------------------------------------------------- the client side

const spawnHost = (dir: string, sqlite: string): void => {
  const child = spawn(process.execPath, [HERE, "--host"], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, TRACT_STORE: resolve(dir), TRACT_DB: sqlite },
  });
  child.unref();
};

const tryConnect = (path: string): Promise<Socket | null> =>
  new Promise((r) => {
    const s = createConnection(path);
    s.once("connect", () => {
      s.removeAllListeners("error");
      r(s);
    });
    s.once("error", () => r(null));
  });

// Only a host's start migrates, and a host lives while any process holds it, which `tract mcp`'s
// front (src/mcp/front.ts) always does. So a host started by older code than this process's would
// never learn a migration that landed since: a host that knows fewer migrations is asked to stop,
// and the next one starts with this code and migrates. Migrations only add (tests/expandcontract.test.ts),
// so the older processes still connected keep working on the newer schema. False: it was asked to
// stop, or was closing; connect again.
const upToDate = (s: Socket, dir: string): Promise<boolean> =>
  new Promise((r) => {
    let buf = "";
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      s.removeListener("data", onData);
      r(ok);
    };
    const onData = (c: Buffer) => {
      buf += c.toString("utf8");
      const nl = buf.indexOf("\n");
      if (nl === -1) return;
      let info: HostInfo | undefined;
      try {
        info = (JSON.parse(buf.slice(0, nl)) as { info?: HostInfo }).info;
      } catch {
        info = undefined;
      }
      if (info && (info.schema ?? 0) >= SCHEMA) return done(true);
      if (info) {
        log(dir, `host ${info.pid} knows migrations up to ${info.schema ?? "an older one"}; this code needs ${SCHEMA}: asking it to hand over`);
        // Read only the one answer: what follows is the host hanging up.
        s.removeListener("data", onData);
        s.once("close", () => done(false));
        s.resume();
        s.write(`${JSON.stringify({ i: 0, op: "stop" })}\n`);
        return;
      }
      s.destroy();
      done(false);
    };
    s.on("data", onData);
    s.once("close", () => done(false));
    s.write(`${JSON.stringify({ i: 0, op: "info" })}\n`);
  });

const lastLog = (dir: string): string => {
  try {
    return readFileSync(logOf(dir), "utf8").trim().split("\n").slice(-3).join("\n");
  } catch {
    return "";
  }
};

// The store a process uses: the folder's host, started if nobody has. `waitMs`: how long to wait
// for a host to come up (moving a big SQLite file in can take a while the first time).
export const connectStore = async (dir = defaultStorePath(), o: { sqlite?: string; waitMs?: number } = {}): Promise<WorkspaceStore> => {
  const sqlite = o.sqlite ?? defaultSqlitePath();
  let socket: Socket | null = null;
  let connecting: Promise<Socket> | null = null;
  let closed = false;
  let next = 1;
  const pending = new Map<number, { ok: (r: Reply) => void; no: (e: Error) => void }>();
  const changeListeners = new Set<(table: string) => void>();
  const current = new AsyncLocalStorage<{ t: number; done: boolean }>();

  const hold = () => {
    if (!socket) return;
    if (pending.size) socket.ref();
    else socket.unref();
  };

  const attach = (s: Socket): Socket => {
    let buf = "";
    s.setEncoding("utf8");
    s.on("data", (chunk: string) => {
      buf += chunk;
      let nl = buf.indexOf("\n");
      while (nl !== -1) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        nl = buf.indexOf("\n");
        if (!line.trim()) continue;
        const msg = JSON.parse(line) as Reply;
        if ("ev" in msg) {
          if (msg.ev === "change") for (const l of changeListeners) l(msg.table);
          // The host was closing when this connection arrived and read none of it: send again.
          else if (socket === s) {
            socket = null;
            for (const p of pending.values()) p.no(new StoreError("The store's host was closing.", "retry"));
            pending.clear();
            s.destroy();
          }
          continue;
        }
        const p = pending.get(msg.i);
        if (!p) continue;
        pending.delete(msg.i);
        if (msg.e) p.no(new StoreError(msg.e.message, msg.e.code));
        else p.ok(msg);
      }
      hold();
    });
    const lost = () => {
      if (socket !== s) return;
      socket = null;
      for (const p of pending.values()) p.no(new StoreError("Lost the connection to Tract's store. Try again.", "connection"));
      pending.clear();
      // Listening carries on with the next host: the feed reconnects on its own.
      if (changeListeners.size && !closed) reconnectListening().catch(() => undefined);
    };
    s.on("close", lost);
    s.on("error", lost);
    return s;
  };

  const connect = (): Promise<Socket> => {
    if (socket) return Promise.resolve(socket);
    connecting ??= (async () => {
      const deadline = Date.now() + (o.waitMs ?? Number(process.env.TRACT_STORE_WAIT_MS ?? 120_000));
      let spawned = 0;
      for (;;) {
        const s = await tryConnect(reachAt(dir));
        if (s && (await upToDate(s, dir))) {
          socket = attach(s);
          return s;
        }
        if (Date.now() > deadline) {
          const why = lastLog(dir);
          throw new StoreError(`Tract's store at ${dir} didn't start.${why ? `\n${why}` : ""}`, "no_host");
        }
        // Start a host; again every few seconds in case the one before was on its way out.
        if (Date.now() - spawned > 3000) {
          spawnHost(dir, sqlite);
          spawned = Date.now();
        }
        await new Promise((r) => setTimeout(r, 50));
      }
    })().finally(() => {
      connecting = null;
    });
    return connecting;
  };

  type Answer = { i: number; r?: Row[]; n?: number; t?: number; info?: HostInfo };
  const send = async (msg: Sent, tries = 3): Promise<Answer> => {
    if (closed) throw new StoreError("The store is closed.");
    const s = await connect();
    const i = next++;
    const reply = new Promise<Answer>((ok, no) => pending.set(i, { ok: ok as (r: Reply) => void, no }));
    s.write(`${JSON.stringify({ ...msg, i })}\n`);
    hold();
    try {
      return await reply;
    } catch (e) {
      if (e instanceof StoreError && e.code === "retry" && tries > 1) return send(msg, tries - 1);
      throw e;
    }
  };

  const reconnectListening = async () => {
    for (let tries = 0; tries < 100 && !closed && changeListeners.size; tries++) {
      try {
        await send({ op: "listen" });
        // Something may have changed while nobody was listening.
        for (const l of changeListeners) l("*");
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
  };

  const txOf = (): number | undefined => {
    const t = current.getStore();
    return t && !t.done ? t.t : undefined;
  };
  const q = async (m: "all" | "run", sql: string, p: Value[]) => send({ op: "q", sql, p: p.map((v) => (v === undefined ? null : v)), m, ...(txOf() ? { t: txOf() } : {}) });

  return sharingReads({
    where: resolve(dir),
    all: async (sql, ...p) => (await q("all", sql, p)).r ?? [],
    one: async (sql, ...p) => (await q("all", sql, p)).r?.[0],
    run: async (sql, ...p) => ({ changes: (await q("run", sql, p)).n ?? 0 }),
    async tx(fn) {
      if (txOf()) return fn();
      const { t } = await send({ op: "begin" });
      if (!t) throw new StoreError("Couldn't start a transaction.");
      const ctx = { t, done: false };
      let out: Awaited<ReturnType<typeof fn>>;
      try {
        out = await current.run(ctx, fn);
      } catch (e) {
        ctx.done = true;
        await send({ op: "end", t, ok: false }).catch(() => undefined);
        throw e;
      }
      ctx.done = true;
      await send({ op: "end", t, ok: true });
      return out;
    },
    async changes(listener) {
      changeListeners.add(listener);
      if (changeListeners.size === 1) await send({ op: "listen" });
      return async () => {
        changeListeners.delete(listener);
      };
    },
    async close() {
      closed = true;
      socket?.end();
      socket = null;
    },
  });
};

// What the host that owns a folder says about itself: where, since when, and what it moved in.
export const hostInfo = async (dir = defaultStorePath()): Promise<HostInfo | null> => {
  const s = await tryConnect(reachAt(dir));
  if (!s) return null;
  return new Promise((r) => {
    let buf = "";
    s.setEncoding("utf8");
    s.on("data", (c: string) => {
      buf += c;
      if (!buf.includes("\n")) return;
      s.end();
      r((JSON.parse(buf.slice(0, buf.indexOf("\n"))) as { info: HostInfo }).info);
    });
    s.write(`${JSON.stringify({ i: 1, op: "info" })}\n`);
  });
};

// Stop the host that owns a folder, if one is running, and wait until it let go of the folder.
export const stopHost = async (dir: string): Promise<void> => {
  const s = await tryConnect(reachAt(dir));
  if (!s) return;
  await new Promise<void>((r) => {
    s.on("close", () => r());
    s.on("error", () => r());
    // Read the reply, or the socket never reports that the host hung up.
    s.resume();
    s.write(`${JSON.stringify({ i: 1, op: "stop" })}\n`);
  });
  const deadline = Date.now() + 10_000;
  while (existsSync(lockOf(dir)) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
};

// Run as the host: `node storehost.ts --host`, with TRACT_STORE and TRACT_DB set by the client.
if (import.meta.main && process.argv.includes("--host")) {
  const dir = defaultStorePath();
  process.on("uncaughtException", (e) => {
    log(dir, `stopped: ${e.stack ?? e.message}`);
    process.exit(1);
  });
  try {
    const h = await host(dir, { sqlite: defaultSqlitePath() });
    if (!h) process.exit(0);
    announce("store");
    const stop = () => {
      h.close()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    };
    process.on("SIGTERM", stop);
    process.on("SIGINT", stop);
    process.on("SIGHUP", stop);
  } catch {
    // Said in the log; the client reads it when the host doesn't come up.
    process.exit(1);
  }
}
