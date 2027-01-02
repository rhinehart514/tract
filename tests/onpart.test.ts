// An agent says which part of the product it's on (src/env/onpart.ts), and the list it picks from
// (src/core/partlist.ts). The product here is made up.

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { InMemoryTransport, LATEST_PROTOCOL_VERSION, type McpServer } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGtm, type Gtm } from "../src/app.ts";
import { picked, pickLine, pickList } from "../src/core/partlist.ts";
import { createEnv, type Env } from "../src/env/index.ts";
import { whoIsOn } from "../src/env/onpart.ts";
import type { Speaker } from "../src/env/said.ts";
import { buildTwo } from "../src/mcp/two.ts";
import { newId } from "../src/protocol/client.ts";
import type { Receipt, Thing } from "../src/protocol/types.ts";
import { memoryStore } from "../src/shared/store.ts";
import { commit, folder, openProduct } from "../src/truth/productmap.ts";

const FIXTURE = fileURLToPath(new URL("fixtures/strelva", import.meta.url));
const agent = (name: string): Speaker => ({ key: `mcp:${name}`, who: { name, is: "agent" }, publicKey: "", reads: null, speaks: null, people: null });
const [claude, codex] = [agent("Claude Code"), agent("Codex")];
const page = "export default function Page() { return null; }\n";
const FILES: Record<string, string> = {
  "package.json": JSON.stringify({ name: "sample", dependencies: { next: "16" } }),
  "next.config.ts": "export default {};",
  "app/page.tsx": page,
  "app/orders/page.tsx": page,
  "app/reports/page.tsx": page,
  "app/unsubscribe/page.tsx": page,
  "app/bulk-unsubscribe/page.tsx": page,
  "app/files/page.tsx": page,
  "app/permissions/page.tsx": page,
  "app/file-permissions/page.tsx": page,
  "lib/orders/refund.ts": "export const refund = () => null;",
  "lib/orders/refund.test.ts": "export {};",
};

let root: string;
let gtm: Gtm;
let env: Env;

const git = (dir: string, ...a: string[]) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" });
const want = async (from: Speaker, input: Record<string, unknown>, space = "shop"): Promise<Receipt> => {
  const [r] = await env.say([{ id: newId(), space, is: "want", act: "on-part", input }], from);
  if (!r) throw new Error("no receipt");
  return r;
};
const parts = async (space = "shop"): Promise<Thing[]> => (await env.look({ at: space, kind: "product-part", limit: 200 }, claude)).groups[0]?.things ?? [];
const on = async (): Promise<string[]> => (await parts()).filter((t) => t.state).map((t) => `${t.name}: ${t.state?.label ?? ""}`);

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "tract-onpart-"));
  gtm = await createGtm(await memoryStore(), () => Promise.resolve([]));
  for (const id of ["shop", "cafe"]) {
    const dir = join(root, id);
    cpSync(FIXTURE, dir, { recursive: true });
    writeFileSync(join(dir, "strelva.tract"), readFileSync(join(dir, "strelva.tract"), "utf8").replace("product: strelva", `product: ${id}`));
    for (const [f, text] of Object.entries(FILES)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    git(dir, "init", "-q");
    git(dir, "add", "-A");
    git(dir, "commit", "-qm", "first", "--no-verify");
    await gtm.truth.register(dir);
  }
  env = createEnv(gtm);
});
afterEach(async () => {
  await gtm.close();
  rmSync(root, { recursive: true, force: true });
});

describe("the list to pick from", () => {
  it("has near twins as one, and keeps apart a name that holds two others", async () => {
    const list = pickList((await openProduct(folder(join(root, "shop")))).map);
    const keys = list.map((p) => p.key);
    expect(keys).toEqual(expect.arrayContaining(["order", "report", "unsubscribe", "file", "permission", "file-permission"]));
    expect(keys).not.toContain("bulk-unsubscribe");
    expect(picked(list, "bulk-unsubscribe")?.key).toBe("unsubscribe");
    expect(picked(list, "nothing-like-it")).toBeNull();
  });
  it("says each one's addresses and where its code is, without its tests", async () => {
    const list = pickList((await openProduct(commit(join(root, "shop"), "HEAD"))).map);
    const order = picked(list, "order");
    expect(order).toMatchObject({ name: "Orders", at: ["/orders"] });
    expect(order?.code.sort()).toEqual(["app/orders", "lib/orders"]);
    expect(pickLine(list.find((p) => p.key === "unsubscribe") ?? list[0] ?? { key: "", name: "", at: [], code: [], also: [] })).toMatch(/^unsubscribe: Unsubscribe, with bulk-unsubscribe \(/);
  });
});

describe("saying which part you're on", () => {
  it("is shown at once, as what that agent said", async () => {
    expect(await want(claude, { part: "order" })).toMatchObject({ was: "done", says: "Shown: you're on Orders." });
    expect(await on()).toEqual(["Orders: Claude Code on it"]);
    expect((await parts()).find((t) => t.name === "Orders")?.says).toMatch(/^Claude Code said they're on this\./);
    // Somebody's word, never read as what happened.
    expect((await parts()).filter((t) => t.standing === "believed").map((t) => t.name)).toEqual(["Orders"]);
  });
  it("moves when it's said again, and two agents can be on one part", async () => {
    await want(claude, { part: "order" });
    await want(codex, { part: "shop/product-part/report" });
    await want(claude, { part: "report" });
    expect(await on()).toEqual(["Reports: Claude Code, Codex on it"]);
  });
  it("can be no one part, or one that isn't listed yet", async () => {
    await want(claude, { part: "order" });
    await want(claude, { part: "none" });
    expect(await on()).toEqual([]);
    expect((await whoIsOn(gtm, "shop"))[0]).toMatchObject({ part: null, isNew: false });
    await want(claude, { part: "new", name: "Saved views" });
    expect(await on()).toEqual(["Saved views: Claude Code on it"]);
  });
  it("refuses a part that isn't there, another product's, and a new one with no name", async () => {
    for (const input of [{ part: "gift-card" }, { part: "cafe/product-part/order" }, { part: "new" }, { part: "" }, { part: "order", who: "Codex" }]) expect((await want(claude, input)).was, JSON.stringify(input)).toBe("refused");
    expect(await on()).toEqual([]);
  });
  it("is dropped after some hours of nothing, and never crosses to another product", async () => {
    await want(claude, { part: "order" });
    expect(await whoIsOn(gtm, "shop", Date.now() + 5 * 3_600_000)).toEqual([]);
    expect(await whoIsOn(gtm, "cafe")).toEqual([]);
  });
  it("keeps two sessions of one agent apart", async () => {
    await want(claude, { part: "order", session: "a" });
    await want(claude, { part: "report", session: "b" });
    expect(await on()).toEqual(["Orders: Claude Code on it", "Reports: Claude Code on it"]);
    await want(claude, { part: "report", session: "a" });
    expect(await on()).toEqual(["Reports: Claude Code (2) on it"]);
  });
  it("has each connection's own session, whatever the agent claims", async () => {
    const call = async (server: McpServer, part: string) => {
      const [client, end] = InMemoryTransport.createLinkedPair();
      const waiting = new Map<number, () => void>();
      client.onmessage = (m) => waiting.get((m as { id: number }).id)?.();
      await server.connect(end);
      await client.start();
      const ask = (id: number, method: string, params: Record<string, unknown>) =>
        new Promise<void>((done) => {
          waiting.set(id, done);
          client.send({ jsonrpc: "2.0", id, method, params }).catch(() => done());
        });
      await ask(1, "initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "claude-code", version: "1" } });
      await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
      await ask(2, "tools/call", { name: "say", arguments: { say: [{ id: "part-1", is: "want", act: "on-part", input: { part, session: "same" } }] } });
      await server.close();
    };
    await call(buildTwo(gtm, { product: "shop", cwd: join(root, "shop") }), "order");
    await call(buildTwo(gtm, { product: "shop", cwd: join(root, "shop") }), "report");
    expect(await on()).toEqual(["Orders: Claude Code on it", "Reports: Claude Code on it"]);
  });
});
