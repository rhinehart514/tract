// An agent's first call works without naming the product: every tool's `product` defaults to the
// product of the repo the agent runs in (a git worktree of it counts), a product's name works as well
// as its id, and a wrong one says which products exist. Reads are marked read-only for harnesses.

import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createGtm, type Gtm } from "../src/app.ts";
import { mainCheckout } from "../src/mcp/scope.ts";
import { buildServer } from "../src/mcp/server.ts";
import { memoryStore } from "../src/shared/store.ts";

const FIXTURE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));

type Tool = { inputSchema: z.ZodType; annotations?: { readOnlyHint?: boolean }; handler: (args: unknown, extra?: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }> };
const tools = (g: Gtm, o: { cwd?: string } = {}) => (buildServer(g, o) as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
const call = async (g: Gtm, o: { cwd?: string }, name: string, args: Record<string, unknown>) => {
  const t = tools(g, o)[name];
  if (!t) throw new Error(`no tool ${name}`);
  return (await t.handler(t.inputSchema.parse(args), {})).content[0]?.text ?? "";
};

let gtm: Gtm;
let dir: string;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "tract-default-"));
  cpSync(FIXTURE, dir, { recursive: true });
  gtm = await createGtm(await memoryStore());
  await gtm.truth.register(dir);
});
afterEach(async () => {
  await gtm.close();
});

describe("the product an agent means", () => {
  it("is the repo's when the call leaves it out", async () => {
    const out = JSON.parse(await call(gtm, { cwd: join(dir) }, "get_checks", {})) as { status: string };
    expect(out.status).toBeTruthy();
  });

  it("is the only one Tract knows, from any folder", async () => {
    const out = JSON.parse(await call(gtm, { cwd: tmpdir() }, "get_offer", {})) as { product: string };
    expect(out.product).toBe("strelva");
  });

  it("is found by its name, in any case", async () => {
    const name = (await gtm.truth.list())[0]?.name ?? "";
    const out = JSON.parse(await call(gtm, {}, "get_offer", { product: name.toUpperCase() })) as { product: string };
    expect(out.product).toBe("strelva");
  });

  it("says which products exist when the name is wrong", async () => {
    await expect(call(gtm, {}, "get_offer", { product: "nope" })).rejects.toThrow(/Unknown product "nope". Tract knows strelva/);
  });

  it("is the main checkout's from a git worktree of it", () => {
    const wt = mkdtempSync(join(tmpdir(), "tract-wt-"));
    mkdirSync(join(wt, "src"));
    writeFileSync(join(wt, ".git"), `gitdir: ${dir}/.git/worktrees/feature\n`);
    expect(mainCheckout(join(wt, "src"))).toBe(dir);
    expect(mainCheckout(dir)).toBeNull();
  });

  it("marks reads read-only and leaves writes alone", () => {
    const t = tools(gtm);
    expect(t.get_checks?.annotations?.readOnlyHint).toBe(true);
    expect(t.list_products?.annotations?.readOnlyHint).toBe(true);
    expect(t.suggest_asset?.annotations?.readOnlyHint).toBeUndefined();
  });
});

describe("a fork's new buyers stay on the fork", () => {
  it("an audience card drawn on a fork doesn't join main's buyers", async () => {
    const t = tools(gtm);
    const run = async (name: string, args: Record<string, unknown>) => {
      const tool = t[name];
      if (!tool) throw new Error(`no tool ${name}`);
      return (await tool.handler(tool.inputSchema.parse(args), {})).content[0]?.text ?? "";
    };
    const mainBuyers = async () => {
      const o = JSON.parse(await run("get_offer", {})) as { gtms: { id: string; audiences: { id: string }[] }[] };
      return Object.fromEntries(o.gtms.map((g) => [g.id, g.audiences.map((a) => a.id)]));
    };
    const before = (await mainBuyers()).main ?? [];
    await run("fork_gtm", { name: "Agencies" });
    await run("propose_architecture", { description: "Try agencies", architecture: { nodes: [{ id: "fork-only-buyers", kind: "audience", label: "Heads of two-person game studios", status: "idea", at: ["100", "180"] }], edges: [] } });
    const after = await mainBuyers();
    expect(after.main).toEqual(before);
    expect(after.agencies).toContain("fork-only-buyers");
    expect(after.main).not.toContain("fork-only-buyers");
  });
});
