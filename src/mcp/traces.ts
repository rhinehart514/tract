// Traces: each tool call an MCP connection makes is written down as one step (src/canvas/traces.ts),
// and `cofork traces` reads the paths back. Only the names of a call's arguments are kept, never their
// values, and an error is kept as its code, never its message: both can hold people's words.

import type { McpServer } from "@modelcontextprotocol/server";
import type { Gtm } from "../app.ts";
import { desirePaths, type PathsRead } from "../core/paths.ts";
import { compressPath, summarize, type TraceRun } from "../core/traces.ts";
import { GtmError } from "../shared/errors.ts";
import { threadLabel } from "./thread.ts";

// A failed call as a short code an agent or a person can count by.
export const errorCode = (e: unknown): string => {
  if (e instanceof GtmError) return e.code;
  const m = e instanceof Error ? e.message : String(e);
  if (/^Input validation error|Invalid arguments/i.test(m)) return "invalid_args";
  if (/^No\b|not found|unknown product/i.test(m)) return "not_found";
  return "error";
};

// The names a call was given, never what they held.
export const argKeys = (a: unknown): string[] => (a && typeof a === "object" && !Array.isArray(a) ? Object.keys(a).sort() : []);

type Path = { path: string[]; n: number };
export interface TracesView {
  runs: (Pick<TraceRun, "run" | "product" | "job" | "harness" | "thread" | "branch" | "startedAt" | "ms" | "steps"> & { path: string })[];
  summary: { runs: number; steps: number; errors: number; pairs: Path[]; triples: Path[]; unused: string[] };
  unsaved: number;
}

// How many recent runs the summary looks across.
export const SUMMARY_RUNS = 200;

// Runs and the summary, the for `cofork traces`.
export const tracesView = async (gtm: Gtm, tools: string[], o: { product?: string; run?: string; limit?: number } = {}): Promise<TracesView> => {
  const all = await gtm.traces.runs({ product: o.product, run: o.run, limit: o.run ? 1 : Math.max(o.limit ?? 10, SUMMARY_RUNS) });
  const shown: TraceRun[] = all.slice(0, o.run ? 1 : (o.limit ?? 10));
  return {
    runs: shown.map((r) => ({ run: r.run, product: r.product, job: r.job, harness: r.harness, thread: r.thread ? threadLabel(r.thread) : "", branch: r.branch, startedAt: r.startedAt, ms: r.ms, path: compressPath(r.steps), steps: r.steps })),
    summary: summarize(all, tools),
    unsaved: gtm.traces.unsaved(),
  };
};

// Every tool's name and the names of the arguments it takes, from its input schema: an argument an
// agent passed that isn't one of them is a guess the paving can name.
export interface ToolShape {
  name: string;
  args?: string[];
}
export const toolShapes = (server: McpServer): ToolShape[] =>
  Object.entries((server as unknown as { _registeredTools: Record<string, { inputSchema?: { shape?: Record<string, unknown> } }> })._registeredTools).map(([name, t]) => {
    const shape = t.inputSchema?.shape;
    return shape && typeof shape === "object" ? { name, args: Object.keys(shape).sort() } : { name };
  });

// The desire paths over the last `days` days, the same for `cofork paths` and the digest.
export const pathsView = async (gtm: Gtm, tools: ToolShape[], o: { product?: string; days?: number; now?: number } = {}): Promise<PathsRead> => {
  const days = o.days ?? 7;
  const runs = await gtm.traces.runs({ product: o.product, limit: SUMMARY_RUNS });
  return desirePaths(runs, tools, { since: new Date((o.now ?? Date.now()) - days * 86_400_000).toISOString() });
};
