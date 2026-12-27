import { readFileSync } from "node:fs";
import { z } from "zod";
import { Config, assertObservation, fanout } from "./model.ts";
import { cachePath, cacheWrite, readCache } from "./cache.ts";
import { configOf, repoRoot, repoFacts } from "./repo.ts";
import { collect } from "./providers.ts";
import { checkRoutes } from "./health.ts";
import { importExperiments, importMetrics, pullGsc } from "./telemetry.ts";
import { fromOps, fromOpsPanel } from "./ops.ts";
import { brief, plan } from "./plan.ts";

export const RESEARCH_HELP = `tract research <command>
  example                                  Print a starter config for tract.research.json
  from-ops <id>                            Print starter config from existing ops presence ledger
  import-ops-panel <file.json>             Import legacy retrieved URLs (not answer-level citations)
  fanout                                   Suggest explicit query probes, not hidden AI queries
  collect --live [--force]                 Run configured grounded-answer API samples (paid requests)
  import <observations.json>               Import consumer or API answer observations
  facts                                    Check configured canonical anchors and public copies
  check [--origin http://localhost:3000]    Check raw HTML, including preview responses; fail on issues
  telemetry gsc <property> <start> <end>    Fetch final daily page totals from Search Console
  telemetry import <metrics.json>          Import page-level aggregate telemetry (no people data)
  experiment import <experiments.json>     Record shipped PRs, comparison windows and controls
  queue [--json]                           Evidence-backed tasks, not a rank report
  status                                   Local cache coverage and location
Set tract.research.json in the product repo. Research never publishes, approves, or merges.
Read the queue over Tract MCP and propose verified code tasks for the existing PR workflow.`;
const json = (x: unknown): string => JSON.stringify(x, null, 2);
const input = (path: string | undefined): unknown => {
  if (!path) throw new Error("Give the JSON file path.");
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
};
export const researchCli = async (cwd: string, args: string[], out: (s: string) => void): Promise<number> => {
  const [command, ...rest] = args;
  if (!command || args.includes("--help") || args.includes("-h")) { out(RESEARCH_HELP); return 0; }
  if (command === "example") {
    out(json(Config.parse({ origin: "https://example.com", questions: [{ id: "first-job", query: "How do I solve the problem this product addresses?", variants: ["What are my alternatives for solving this problem?"], evidence: { kind: "hypothesis", ref: "Replace with a real customer question or search query" }, files: ["README.md"] }], facts: [], routes: [] })));
    return 0;
  }
  if (command === "from-ops" && rest[0]) { out(json(fromOps(rest[0]))); return 0; }
  const repo = repoRoot(cwd), c = configOf(repo);
  if (command === "import-ops-panel") { const observations = fromOpsPanel(c, input(rest[0])); cacheWrite(repo, { observations }); out(json({ imported: observations.length })); return 0; }
  if (command === "fanout") { out(json(fanout(c))); return 0; }
  if (command === "facts") {
    const result = repoFacts(repo, c);
    out(json(result)); return result.issues.length ? 1 : 0;
  }
  if (command === "collect") {
    if (!rest.includes("--live")) throw new Error("Paid API research requires --live. Use import for captured answers.");
    const result = await collect(repo, c, rest.includes("--force"));
    out(json(result)); return result.errors.length || result.missing.length || !c.providers.length ? 1 : 0;
  }
  if (command === "import") {
    const observations = z.array(z.unknown()).max(5000).parse(input(rest[0])).map((v) => assertObservation(c, v));
    cacheWrite(repo, { observations }); out(json({ imported: observations.length })); return 0;
  }
  if (command === "check") {
    const i = rest.indexOf("--origin");
    if (i >= 0 && !rest[i + 1]) throw new Error("--origin needs a URL.");
    const result = await checkRoutes(repo, c, i >= 0 ? rest[i + 1] : undefined);
    out(json(result)); return !result.length || result.some((r) => r.status !== "pass") ? 1 : 0;
  }
  if (command === "telemetry") {
    if (rest[0] === "import") { out(json({ imported: importMetrics(repo, c, input(rest[1])) })); return 0; }
    if (rest[0] === "gsc" && rest[1] && rest[2] && rest[3]) {
      out(json(await pullGsc(repo, c, rest[1], rest[2], rest[3]))); return 0;
    }
    throw new Error("Use telemetry import <file> or telemetry gsc <property> <start> <end>.");
  }
  if (command === "experiment" && rest[0] === "import") { out(json({ imported: importExperiments(repo, c, input(rest[1])) })); return 0; }
  if (command === "queue") {
    const result = plan(repo, c); out(rest.includes("--json") ? json(result) : brief(result)); return 0;
  }
  if (command === "status") {
    const cache = readCache(repo);
    out(json({ path: cachePath(repo), questions: c.questions.length, observations: cache.observations.length, metrics: cache.metrics.length, routes: cache.routes.length, experiments: cache.experiments.length })); return 0;
  }
  throw new Error(`Unknown research command: ${command}`);
};
