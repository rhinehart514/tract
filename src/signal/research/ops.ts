// Import the existing ops GEO ledger without changing it or trusting its old citation heuristic.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { fingerprint } from "./cache.ts";
import { Citation, Config, assertObservation, queries } from "./model.ts";

const Ledger = z.object({ domain: z.string(), prompts: z.array(z.string()).default([]), agent_jobs: z.array(z.string()).default([]) });
export const fromOps = (id: string) => {
  if (!/^[\w-]{1,80}$/.test(id)) throw new Error("Expected an ops product id.");
  const file = join(process.env.OPS_HOME ?? join(homedir(), ".ops"), "presence", `${id}.json`);
  const ledger = Ledger.parse(JSON.parse(readFileSync(file, "utf8")) as unknown);
  const origin = new URL(ledger.domain.includes("://") ? ledger.domain : `https://${ledger.domain}`).origin;
  return Config.parse({ origin, questions: [...new Set([...ledger.prompts, ...ledger.agent_jobs])].slice(0, 200).map((query) => ({ id: `ops-${fingerprint(query).slice(0, 12)}`, query, evidence: { kind: "hypothesis", ref: `ops presence ledger: ${id}; verify real demand before prioritizing` } })) });
};

const Panel = z.object({
  summary: z.object({ id: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), model: z.string() }),
  results: z.array(z.object({ prompt: z.string(), run: z.number(), answer: z.string().optional(), queries: z.array(z.string()).optional(), sources: z.array(z.object({ url: z.string().nullable(), title: z.string().nullable() })).optional(), error: z.string().optional() })).max(5000),
});
export const fromOpsPanel = (c: Config, raw: unknown) => {
  const p = Panel.parse(raw);
  return p.results.map((r) => {
    const q = c.questions.find((q) => queries(q).includes(r.prompt));
    if (!q) throw new Error("Panel prompt is not in the configured questions. Import the ledger first.");
    // The old GEO panel stores all groundingChunks, not which chunks support a final answer.
    // Preserve those URLs as retrieved, never promote them to answer-level citations.
    const citations = (r.sources ?? []).flatMap((s) => {
      const candidate = Citation.safeParse({ url: s.url, title: s.title ?? undefined, kind: "retrieved" });
      return candidate.success ? [candidate.data] : [];
    });
    return assertObservation(c, { questionId: q.id, query: r.prompt, surface: "gemini-api", model: p.summary.model, observedAt: `${p.summary.date}T00:00:00Z`, context: `Legacy ops panel run ${r.run}; day resolution; per-run model not recorded`, status: r.error || !r.answer ? "error" : "no-citations", error: r.error || !r.answer ? "Legacy panel failed or returned no answer" : undefined, answer: r.answer ?? "", actualQueries: r.queries ?? [], citations });
  });
};
