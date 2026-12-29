// What's packed is what's in use (src/carry.ts): in a dev build that's its own copy of the strategy.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { pack } from "../src/carry.ts";
import { memoryStore } from "../src/shared/store.ts";
import { devCopyOf } from "../src/truth/files.ts";

afterEach(() => vi.unstubAllEnvs());
it("packs a dev build's own copy when it has one, and the real file otherwise", async () => {
  const dir = mkdtempSync(join(tmpdir(), "carry-"));
  vi.stubEnv("TRACT_DB", join(dir, "data", "tract.db"));
  const file = join(dir, "acme.tract");
  writeFileSync(file, "real");
  const { copy } = devCopyOf(file);
  mkdirSync(dirname(copy), { recursive: true });
  writeFileSync(copy, "dev");
  const db = await memoryStore();
  await db.run("insert into products (id, name, dir, truth_version) values ('acme', 'Acme', ?, '')", dir);
  const text = async () => (await pack(db, { fileOf: async () => file, you: join(dir, "none") })).files.map((f) => f.text);
  expect(await text()).toEqual(["real"]);
  vi.stubEnv("TRACT_DEV", "1");
  expect(await text()).toEqual(["dev"]);
  await db.close();
});
