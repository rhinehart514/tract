import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createLive, type LiveEvent } from "../src/server/live.ts";
import { connectStore, host } from "../src/shared/storehost.ts";

const until = async (check: () => boolean, ms = 20_000, each?: () => Promise<void>) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await each?.();
    await new Promise((r) => setTimeout(r, 50));
  }
};

describe("live changes", () => {
  it("says which product changed: its .tract file, its requests, a start", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tract-live-"));
    writeFileSync(join(dir, "alpha.tract"), "product: alpha\n");
    const storeDir = join(dir, "tract.pg");
    const h = await host(storeDir, { sqlite: join(dir, "none.db"), idleMs: 60_000 });
    // The app's connection, and another writer (as `tract mcp` is) with its own connection.
    const store = await connectStore(storeDir);
    const writer = await connectStore(storeDir);
    let run: { status: string; step: string } = { status: "running", step: "Reading the repo" };
    const live = createLive({ products: async () => [{ id: "alpha", dir }], store, starting: () => run, every: 50 });
    const got: LiveEvent[] = [];
    const off = live.subscribe((e) => got.push(e));
    // Listening has begun once a write is heard: write a setting until one is, rather than guess
    // how long the listener takes to start on a busy machine. Its baseline read the requests first.
    let probe = 0;
    await until(() => got.some((e) => e.kind === "activity"), 20_000, async () => {
      await writer.run(`insert into product_settings values ('alpha', 'probe', '${++probe}') on conflict (product, key) do update set value = excluded.value`);
    });

    await writer.run("insert into agent_requests (product, branch, instruction) values ('alpha', 'main', 'Draft the launch post')");
    await until(() => got.some((e) => e.kind === "requests" && e.product === "alpha"));
    // A step on a running request is a change too (the board shows it as it happens).
    await writer.run("update agent_requests set status = 'running', progress = 'Reading Stripe' where product = 'alpha'");
    await until(() => got.filter((e) => e.kind === "requests").length === 2);
    // A table no signature reads changes nothing.
    const n = got.length;
    await writer.run("insert into clicks (product, target, action) values ('alpha', 'x', 'y')");
    await new Promise((r) => setTimeout(r, 200));
    expect(got.length).toBe(n);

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
    await writer.run("insert into agent_requests (product, branch, instruction) values ('alpha', 'main', 'Again')");
    await new Promise((r) => setTimeout(r, 200));
    expect(got.length).toBe(seen);
    live.close();
    await writer.close();
    await store.close();
    await h?.close();
  });
});
