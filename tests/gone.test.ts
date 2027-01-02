// A product whose folder is gone (moved, a worktree taken down, a temp folder swept) takes nothing from the
// others: what waits on them is still read, and the one that's lost says so.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createGtm } from "../src/app.ts";
import { createEnv } from "../src/env/index.ts";
import type { Speaker } from "../src/env/said.ts";
import { memoryStore } from "../src/shared/store.ts";

const root = mkdtempSync(join(tmpdir(), "tract-gone-"));
afterEach(() => rmSync(root, { recursive: true, force: true }));
const person: Speaker = { key: "k", who: { name: "You", is: "person" }, publicKey: "", reads: null, speaks: null, people: null };

it("reads what's next on the others", async () => {
  const gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  const env = createEnv(gtm);
  for (const id of ["lost", "here"]) {
    mkdirSync(join(root, id));
    writeFileSync(join(root, id, `${id}.tract`), `tract: 1\nproduct: ${id}\nname: ${id}\npromise: It does one thing\noffer: Access\nprice: $9\naudiences:\n  - id: teams\n    who: Small teams\n`);
    await gtm.truth.register(join(root, id));
  }
  const next = async (at?: string) => (await env.look({ ...(at ? { at } : {}), kind: "next" }, person)).groups[0]?.things.map((t) => t.name) ?? [];
  const [one, all] = [await next("here"), await next()];
  rmSync(join(root, "lost"), { recursive: true });

  expect(await next("here")).toEqual(one);
  expect(await next()).toEqual(all);
  // With none left to read, nothing is said to be waiting only because nothing could be read.
  rmSync(join(root, "here"), { recursive: true });
  await expect(next()).rejects.toThrow();
});
