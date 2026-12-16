// Which tools agents call, from which harness, and how each call went: one line per call in a file on
// this machine, so `tract usage` can say which tools earn their place and where agents get stuck.
// What a call asked for and what it returned stay out; an error keeps its first words, to say why.
// TRACT_MCP_LOG names the file, or `off` keeps none.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { defaultSqlitePath } from "../shared/store.ts";

export interface ToolCall {
  at: string;
  tool: string;
  client: string;
  product: string | null;
  ok: boolean;
  empty: boolean;
  ms: number;
  why?: string;
}

export const usageFile = (): string | null => {
  const set = process.env.TRACT_MCP_LOG;
  if (set === "off") return null;
  return set || join(dirname(defaultSqlitePath()), "mcp-calls.jsonl");
};

export const logCall = (file: string | null, c: ToolCall): void => {
  if (!file) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${JSON.stringify(c)}\n`);
  } catch {
    // A log that can't be written never stops a call.
  }
};

// A result is empty when every list at its top level is empty, like a search that found nothing.
export const isEmpty = (text: string): boolean => {
  try {
    const j: unknown = JSON.parse(text);
    if (!j || typeof j !== "object" || Array.isArray(j)) return Array.isArray(j) && j.length === 0;
    const lists = Object.values(j).filter(Array.isArray);
    return lists.length > 0 && lists.every((a) => a.length === 0);
  } catch {
    return false;
  }
};

export const readCalls = (file: string | null, sinceDays: number, now = Date.now()): ToolCall[] => {
  if (!file || !existsSync(file)) return [];
  const from = now - sinceDays * 86_400_000;
  return readFileSync(file, "utf8")
    .split("\n")
    .flatMap((l) => {
      try {
        const c = JSON.parse(l) as ToolCall;
        return Date.parse(c.at) >= from ? [c] : [];
      } catch {
        return [];
      }
    });
};

export interface ToolUsage {
  tool: string;
  calls: number;
  errors: number;
  empty: number;
  clients: string[];
  // The most common reason it failed, with how many times.
  why: { said: string; n: number } | null;
}

// Per tool, busiest first, and the listed tools nobody called.
export const summarize = (calls: ToolCall[], listed: string[]): { tools: ToolUsage[]; unused: string[]; clients: Record<string, number> } => {
  const by = new Map<string, ToolCall[]>();
  for (const c of calls) by.set(c.tool, [...(by.get(c.tool) ?? []), c]);
  const tools = [...by].map(([tool, cs]): ToolUsage => {
    const whys = new Map<string, number>();
    for (const c of cs) if (c.why) whys.set(c.why, (whys.get(c.why) ?? 0) + 1);
    const top = [...whys].sort((a, b) => b[1] - a[1])[0];
    return { tool, calls: cs.length, errors: cs.filter((c) => !c.ok).length, empty: cs.filter((c) => c.empty).length, clients: [...new Set(cs.map((c) => c.client))], why: top ? { said: top[0], n: top[1] } : null };
  });
  const clients: Record<string, number> = {};
  for (const c of calls) clients[c.client] = (clients[c.client] ?? 0) + 1;
  return { tools: tools.sort((a, b) => b.calls - a.calls), unused: listed.filter((t) => !by.has(t)).sort(), clients };
};
