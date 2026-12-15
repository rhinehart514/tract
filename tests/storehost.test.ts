// A host started by older code (before an upgrade added migrations) is replaced by the first client
// with newer code: it's stopped, a new host runs the missing migrations, and the client's query works.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { connectStore, hostBehind, SCHEMA, socketOf, stopHost } from "../src/shared/storehost.ts";

const tmp = mkdtempSync(join(tmpdir(), "tract-host-"));
const STORE = join(tmp, "tract.pg");
afterAll(async () => {
  await stopHost(STORE);
  rmSync(tmp, { recursive: true, force: true });
});

describe("the store's host", () => {
  it("is behind when it knows an older schema, or reports none", () => {
    expect(hostBehind({ schema: SCHEMA })).toBe(false);
    expect(hostBehind({ schema: SCHEMA + 1 })).toBe(false);
    expect(hostBehind({ schema: SCHEMA - 1 })).toBe(true);
    expect(hostBehind({})).toBe(true);
    expect(hostBehind(null)).toBe(false);
  });

  it("an older host is stopped and replaced, and the newest columns are there", async () => {
    // A stand-in for a host from before the last migration: answers info without a schema, and stops when asked.
    let stopped = false;
    const lock = `${STORE}.lock`;
    writeFileSync(lock, String(process.pid));
    const old = createServer((s) => {
      s.setEncoding("utf8");
      s.on("data", (line: string) => {
        for (const raw of line.split("\n").filter(Boolean)) {
          const m = JSON.parse(raw) as { i: number; op: string };
          if (m.op === "info") s.write(`${JSON.stringify({ i: m.i, info: { dir: STORE, pid: process.pid, started: "", imported: null } })}\n`);
          else if (m.op === "stop") {
            stopped = true;
            s.end(`${JSON.stringify({ i: m.i })}\n`);
            old.close();
            rmSync(lock, { force: true });
          } else s.write(`${JSON.stringify({ i: m.i, e: { message: 'column "ended_at" does not exist', code: "42703" } })}\n`);
        }
      });
    });
    await new Promise<void>((r) => old.listen(socketOf(STORE), () => r()));

    const store = await connectStore(STORE, { sqlite: join(tmp, "none.db") });
    const cols = await store.all("select column_name from information_schema.columns where table_name = 'agent_runs' and column_name = 'ended_at'");
    expect(stopped).toBe(true);
    expect(cols).toHaveLength(1);
    await store.close();
  }, 60_000);
});
