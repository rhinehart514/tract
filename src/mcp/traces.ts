// Traces over MCP: each tool call this connection makes is written down as one step (src/canvas/traces.ts),
// and get_traces reads the paths back. Only the names of a call's arguments are kept, never their
// values, and an error is kept as its code, never its message: both can hold people's words.

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Gtm } from "../app.ts";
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

const StepOut = z.object({ tool: z.string(), at: z.string(), ms: z.number(), error: z.string().nullable(), args: z.array(z.string()) });
const RunOut = z.object({
  run: z.string(),
  product: z.string(),
  job: z.string(),
  harness: z.string(),
  thread: z.string(),
  branch: z.string(),
  startedAt: z.string(),
  ms: z.number(),
  path: z.string(),
  steps: z.array(StepOut),
});
const Path = z.object({ path: z.array(z.string()), n: z.number().int() });
const TracesOut = z.object({
  runs: z.array(RunOut),
  summary: z.object({ runs: z.number().int(), steps: z.number().int(), errors: z.number().int(), pairs: z.array(Path), triples: z.array(Path), unused: z.array(z.string()) }),
  unsaved: z.number().int(),
});
export type TracesView = z.infer<typeof TracesOut>;

// How many recent runs the summary looks across.
export const SUMMARY_RUNS = 200;

// Runs and the summary, the same for get_traces and `tract traces`.
export const tracesView = async (gtm: Gtm, tools: string[], o: { product?: string; run?: string; limit?: number } = {}): Promise<TracesView> => {
  const all = await gtm.traces.runs({ product: o.product, run: o.run, limit: o.run ? 1 : Math.max(o.limit ?? 10, SUMMARY_RUNS) });
  const shown: TraceRun[] = all.slice(0, o.run ? 1 : (o.limit ?? 10));
  return {
    runs: shown.map((r) => ({ run: r.run, product: r.product, job: r.job, harness: r.harness, thread: r.thread ? threadLabel(r.thread) : "", branch: r.branch, startedAt: r.startedAt, ms: r.ms, path: compressPath(r.steps), steps: r.steps })),
    summary: summarize(all, tools),
    unsaved: gtm.traces.unsaved(),
  };
};

export const registerTraceTools = (server: McpServer, gtm: Gtm, tools: () => string[]): void => {
  server.registerTool(
    "get_traces",
    {
      title: "Agent traces",
      description:
        "The paths agents walked through Tract's tools, newest run first: for each run its job (what begin_run said it was for), the agent, thread and branch, then every tool it called in order with how long each took and the error's code when one failed, and the names of the arguments it passed (never their values). summary: the tool pairs and triples called one after another most often across recent runs, and the tools no run used. Read-only, and nothing in it is anyone's words but the job. Pass run for one run's steps.",
      inputSchema: z.object({ product: z.string().optional(), run: z.string().optional(), limit: z.number().int().min(1).max(50).default(10) }),
      outputSchema: TracesOut,
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ product, run, limit }) => {
      const v = await tracesView(gtm, tools(), { product, run, limit });
      return { content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }], structuredContent: v };
    },
  );
};
