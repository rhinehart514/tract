import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createLive, type LiveEvent } from "../src/server/live.ts";
import { openDb } from "../src/shared/db.ts";

const until = async (check: () => boolean, ms = 10_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe("live changes", () => {
  it("says which product changed: its .tract file, its requests, a start", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-live-"));
    writeFileSync(join(dir, "alpha.tract"), "product: alpha\n");
    const dbPath = join(dir, "tract.db");
    // Another writer (as `tract mcp` is): its own connection to the same file.
    const writer = openDb(dbPath);
    let run: { status: string; step: string } = { status: "running", step: "Reading the repo" };
    const live = createLive({ products: () => [{ id: "alpha", dir }], dbPath, starting: () => run, every: 50 });
    const got: LiveEvent[] = [];
    const off = live.subscribe((e) => got.push(e));

    writer.prepare("insert into agent_requests (product, branch, instruction) values ('alpha', 'main', 'Draft the launch post')").run();
    await until(() => got.some((e) => e.kind === "requests" && e.product === "alpha"));

    writeFileSync(join(dir, "alpha.tract"), "product: alpha\nname: Alpha\n");
    await until(() => got.some((e) => e.kind === "file" && e.product === "alpha"));

    live.track("/repo");
    await until(() => got.some((e) => e.kind === "start" && e.dir === "/repo"));
    const starts = () => got.filter((e) => e.kind === "start").length;
    run = { status: "done", step: "Ready" };
    await until(() => starts() === 2);

    // Nobody listening: nothing runs, and nothing arrives.
    off();
    const seen = got.length;
    writer.prepare("insert into agent_requests (product, branch, instruction) values ('alpha', 'main', 'Again')").run();
    await new Promise((r) => setTimeout(r, 200));
    expect(got.length).toBe(seen);
    live.close();
    writer.close();
  });
});
