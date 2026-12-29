// Self-hosting Cofork: a dev build (TRACT_DEV=1, `pnpm dev`) is Cofork's own code while it's being
// changed, so it never overwrites a product's real .tract file. It writes a copy beside the store,
// reads its own copy back, and only `cofork promote` puts its changes into the real file, merged with
// whatever changed there since. Also expand and contract: a field a newer Cofork wrote survives an
// older one writing the file, and the store's migrations only ever add.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { MIGRATIONS } from "../src/shared/schema.ts";
import { devCopyOf, promoteDevCopy, readDoc, updateDoc } from "../src/truth/files.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva/strelva.tract", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "tract-devcopy-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

let file = "";
let n = 0;
const was = { dev: process.env.TRACT_DEV, db: process.env.TRACT_DB };
beforeEach(() => {
  process.env.TRACT_DB = join(tmp, `data-${++n}`, "tract.db");
  file = join(tmp, `repo-${n}`, "strelva.tract");
  cpSync(FIXTURE, file);
});
afterEach(() => {
  process.env.TRACT_DEV = was.dev;
  process.env.TRACT_DB = was.db;
  if (was.dev === undefined) delete process.env.TRACT_DEV;
  if (was.db === undefined) delete process.env.TRACT_DB;
});

describe("a dev build's copy of the .tract file", () => {
  it("leaves the real file alone, and reads its own writes back", () => {
    const real = readFileSync(file, "utf8");
    process.env.TRACT_DEV = "1";
    updateDoc(file, (d) => void (d.promise = "Changed by a dev build."));
    expect(readFileSync(file, "utf8")).toBe(real);
    expect(existsSync(devCopyOf(file).copy)).toBe(true);
    expect(readDoc(file).promise).toBe("Changed by a dev build.");
    // The Cofork you use, not a dev build, still reads the real file.
    delete process.env.TRACT_DEV;
    expect(readDoc(file).promise).not.toBe("Changed by a dev build.");
  });

  it("promotes into the real file, keeping what changed there meanwhile", () => {
    process.env.TRACT_DEV = "1";
    updateDoc(file, (d) => void (d.promise = "From the dev build."));
    delete process.env.TRACT_DEV;
    updateDoc(file, (d) => void (d.buyer = "From the Cofork in use."));
    expect(promoteDevCopy(file).did).toBe("promoted");
    const d = readDoc(file);
    expect(d.promise).toBe("From the dev build.");
    expect(d.buyer).toBe("From the Cofork in use.");
    expect(existsSync(devCopyOf(file).copy)).toBe(false);
  });

  it("says so when both changed the same field, and changes nothing", () => {
    process.env.TRACT_DEV = "1";
    updateDoc(file, (d) => void (d.promise = "Dev."));
    delete process.env.TRACT_DEV;
    updateDoc(file, (d) => void (d.promise = "Real."));
    const before = readFileSync(file, "utf8");
    expect(promoteDevCopy(file).did).toBe("conflict");
    expect(readFileSync(file, "utf8")).toBe(before);
    expect(existsSync(devCopyOf(file).copy)).toBe(true);
  });

  it("drops the copy on --drop", () => {
    const real = readFileSync(file, "utf8");
    process.env.TRACT_DEV = "1";
    updateDoc(file, (d) => void (d.promise = "Thrown away."));
    expect(promoteDevCopy(file, true).did).toBe("dropped");
    expect(readFileSync(file, "utf8")).toBe(real);
    expect(readDoc(file).promise).not.toBe("Thrown away.");
  });
});

describe("expand and contract", () => {
  it("keeps a field a newer Cofork wrote when this one writes the file", () => {
    writeFileSync(file, `${readFileSync(file, "utf8")}\nlater_field:\n  kept: true\n`);
    updateDoc(file, (d) => void (d.buyer = "Written by this Cofork."));
    expect(readFileSync(file, "utf8")).toMatch(/later_field:\n {2}kept: true/);
  });

  // Old and new processes share one store while Cofork is being changed (an older stage0, a tools
  // worker that hasn't reloaded yet), so a migration may only add what older code ignores.
  it("migrations only add, and a new column an older Cofork won't fill has a default", () => {
    for (const m of MIGRATIONS) {
      const sql = m.sql.replace(/--.*$/gm, "");
      expect(sql, `migration ${m.version}`).not.toMatch(/\bdrop\s+(table|column|index|trigger|function|view)\b|\brename\b|\balter\s+column\b|^\s*truncate\b/im);
      for (const add of sql.matchAll(/add\s+column\s+[^,;]+/gi)) expect(add[0], `migration ${m.version}`).not.toMatch(/not\s+null(?![\s\S]*default)/i);
    }
  });
});
