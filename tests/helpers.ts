// What every suite needs: a throwaway copy of the Strelva fixture, a wait, the HTTP API and the MCP tools.

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { McpServer } from "@modelcontextprotocol/server";

export const EXAMPLE = fileURLToPath(new URL("./fixtures/strelva", import.meta.url));
export const tmp = (prefix = "tract-"): string => mkdtempSync(join(tmpdir(), prefix));

// A copy of the fixture repo; with `slug`, its product is renamed to that.
export const fixture = (slug?: string): string => {
  const dir = tmp(`tract-${slug ?? "strelva"}-`);
  cpSync(EXAMPLE, dir, { recursive: true });
  const p = join(dir, "strelva.tract");
  if (slug) writeFileSync(p, readFileSync(p, "utf8").replace("product: strelva", `product: ${slug}`));
  return dir;
};

export const until = async (ok: () => boolean, ms = 10_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 5));
  }
};

export const call = (app: { request: (path: string, init: RequestInit) => Response | Promise<Response> }, method: string, path: string, body?: unknown) =>
  app.request(path, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });

export type Tool = { handler: (args: unknown) => Promise<{ content: { text: string }[] }>; description?: string };
export const toolsOf = (server: McpServer): Record<string, Tool> => (server as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
// One server for a whole conversation, the way a harness holds one connection; each answer parsed.
export const session = (server: McpServer) => async (name: string, args: Record<string, unknown>) => {
  const t = toolsOf(server)[name];
  if (!t) throw new Error(`no tool ${name}`);
  return JSON.parse((await t.handler(args)).content[0]?.text ?? "null") as Record<string, unknown>;
};
