// Only a host's start migrates, and `tract mcp`'s front keeps a host alive for a whole session. So a
// host started by older code, knowing fewer migrations, is asked to hand over when newer code
// connects, and the next host (this code) migrates. Here the "older host" is a stand-in that answers
// `info` with an old schema and closes when asked to stop.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { MIGRATIONS } from "../src/shared/schema.ts";
import { connectStore, hostInfo, socketOf, stopHost } from "../src/shared/storehost.ts";

const tmp = mkdtempSync(join(tmpdir(), "tract-handover-"));
const STORE = join(tmp, "tract.pg");
afterAll(async () => {
  await stopHost(STORE);
  rmSync(tmp, { recursive: true, force: true });
});

it("asks a host on older code to hand over, and the next one has every migration", async () => {
  const path = socketOf(STORE);
  let stopped = false;
  const old = createServer((s) => {
    s.setEncoding("utf8");
    s.on("data", (line: string) => {
      const m = JSON.parse(line.trim()) as { i: number; op: string };
      if (m.op === "info") s.write(`${JSON.stringify({ i: m.i, info: { dir: STORE, pid: process.pid, started: "", imported: null, schema: 1 } })}\n`);
      if (m.op === "stop") {
        stopped = true;
        s.end(`${JSON.stringify({ i: m.i })}\n`);
        old.close();
      }
    });
  });
  await new Promise<void>((r) => old.listen(path, r));
  const store = await connectStore(STORE, { sqlite: join(tmp, "tract.db"), waitMs: 20_000 });
  const rows = await store.all("select max(version) v from schema_migrations");
  expect(stopped).toBe(true);
  expect(Number(rows[0]?.v)).toBe(MIGRATIONS.at(-1)?.version);
  expect((await hostInfo(STORE))?.schema).toBe(MIGRATIONS.at(-1)?.version);
  await store.close();
  expect(existsSync(path)).toBe(true);
});
