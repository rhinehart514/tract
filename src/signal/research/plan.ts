import { fingerprint, readCache, type CacheRead } from "./cache.ts";
import { compareExperiment } from "./telemetry.ts";
import { routeKey } from "./health.ts";
import { isOurs, queries, type Config } from "./model.ts";
import { fileEvidence, has, repoFacts } from "./repo.ts";

export interface Task {
  id: string;
  kind: "code" | "investigate" | "offsite" | "collect";
  title: string;
  evidence: string[];
  files: string[];
  acceptance: string[];
  priority: number;
}
const task = (key: unknown, t: Omit<Task, "id">): Task => ({ id: fingerprint(key).slice(0, 16), ...t });
const uniq = <T>(list: T[]): T[] => [...new Set(list)];
const cap = (s: string, n = 180): string => s.replace(/\s+/g, " ").slice(0, n);

export const plan = (repo: string, c: Config, data: CacheRead = readCache(repo), now = Date.now()) => {
  const facts = repoFacts(repo, c);
  const tasks: Task[] = [];
  const cutoff = now - c.maxAgeDays * 86_400_000;
  for (const issue of facts.issues) tasks.push(task(["fact", issue.id, issue.file], {
    kind: issue.kind === "source-changed" ? "investigate" : "code", title: issue.kind === "source-changed" ? `Reconcile changed source for ${issue.id}` : `Reconcile ${issue.id} in ${issue.file}`,
    evidence: [`Configured fact ${issue.id}: ${issue.kind}; source ${issue.source}; target ${issue.file}; expected literal ${cap(issue.expected)}`],
    files: uniq([issue.source, issue.file]), acceptance: ["Read the source and target in context. Do not invent or overwrite product truth.", "Correct the public claim only if the source proves it; rerun tract research facts."], priority: 100,
  }));
  for (const rule of c.routes) {
    const result = data.routes.find((r) => r.path === rule.path && r.configHash === routeKey(c, rule) && Date.parse(r.at) >= cutoff);
    if (!result || result.status === "error") {
      tasks.push(task(["route-check", rule.path], { kind: "collect", title: `Check raw HTML of ${rule.path}`, evidence: [result ? `${result.at}: ${result.problems.join("; ")}` : "No recent check for configured production origin"], files: rule.file ? [rule.file] : [], acceptance: ["Run tract research check against the configured public origin."], priority: 65 }));
    } else if (result.status === "fail") {
      tasks.push(task(["route", rule.path], { kind: rule.file ? "code" : "investigate", title: `Fix public retrieval of ${rule.path}`, evidence: [`${result.at} ${result.url}`, ...result.problems], files: rule.file ? [rule.file] : [], acceptance: ["Confirm route and expectations in the repo, then repair the public response without adding hidden SEO text.", "Run the raw HTML check against the PR preview; record production after merge."], priority: 95 }));
    }
  }
  const questionReports = c.questions.map((q) => {
    const recent = data.observations.filter((o) => o.questionId === q.id && queries(q).includes(o.query) && Date.parse(o.observedAt) >= cutoff && Date.parse(o.observedAt) <= now);
    // No fabricated panel rank. A fresh successful repeat is a sample; errors and unknown citations
    // remain visible separately, and API/consumer surfaces are never pooled into one percentage.
    const bySurface = uniq(recent.map((o) => o.surface)).map((surface) => {
      const observations = recent.filter((o) => o.surface === surface);
      const cited = observations.filter((o) => o.status === "ok" && o.citations.some((c) => c.kind === "cited"));
      return { surface, samples: observations.length, answerCitations: cited.length, ownCitations: cited.filter((o) => o.citations.some((x) => x.kind === "cited" && isOurs(c, x.url))).length, unresolved: observations.filter((o) => o.citations.some((x) => x.kind === "unresolved")).length, errors: observations.filter((o) => o.status === "error").length };
    });
    const external = new Map<string, Set<string>>();
    for (const o of recent.filter((o) => o.status === "ok")) for (const cit of o.citations.filter((x) => x.kind === "cited" && !isOurs(c, x.url))) {
      const key = cit.url;
      const seen = external.get(key) ?? new Set<string>();
      seen.add(fingerprint(o)); external.set(key, seen);
    }
    const sources = [...external].map(([url, obs]) => ({ url, samples: obs.size })).sort((a, b) => b.samples - a.samples || a.url.localeCompare(b.url)).slice(0, 20);
    const files = q.files.map((f) => fileEvidence(repo, f));
    const coverage = q.required.map((r) => ({ expected: r, files: files.filter((f) => f.status === "read" && has(f.content, r)).map((f) => f.file) }));
    const missing = coverage.filter((r) => !r.files.length).map((r) => r.expected);
    const known = bySurface.some((r) => r.answerCitations > 0);
    const gapObserved = bySurface.some((r) => r.answerCitations > r.ownCitations);
    const routeMetrics = q.route ? data.metrics.filter((m) => m.page === new URL(q.route ?? "/", c.origin).href && m.surface === "google-generative-ai" && Date.parse(m.date) >= cutoff) : [];
    const impressions = routeMetrics.reduce((n, m) => n + (m.impressions ?? 0), 0);
    const basePriority = q.priority * 10 + (q.evidence.kind === "hypothesis" ? 0 : 10) + Math.min(15, Math.floor(Math.log10(1 + impressions) * 5));
    const observed = bySurface.map((r) => `${r.surface}: ${r.ownCitations}/${r.answerCitations} resolved cited answers cite an owned URL; ${r.errors} errors; ${r.unresolved} unresolved samples`);
    const evidence = [`Intent: ${q.query}`, `Demand (${q.evidence.kind}): ${q.evidence.ref}`, ...observed, ...(routeMetrics.length ? [`Configured page: ${impressions} recent generative AI impressions in observed page rows (not query-level attribution)`] : []), ...sources.slice(0, 5).map((v) => `External citation (${v.samples} samples): ${v.url}`)];
    if (!known) {
      tasks.push(task(["collect", q.id], { kind: "collect", title: `Gather citation evidence: ${cap(q.query, 100)}`, evidence, files: q.files, acceptance: ["Capture current answer-level URLs for at least two distinct surfaces or variants; record failures separately.", "Do not interpret unobserved answers as missing visibility."], priority: basePriority }));
    } else if (gapObserved || missing.length) {
      tasks.push(task(["gap", q.id], { kind: "investigate", title: `Investigate coverage: ${cap(q.query, 100)}`, evidence: [...evidence, ...missing.map((m) => `Expected literal not found in configured candidate files: ${cap(m)}`)], files: q.files, acceptance: ["Read cited sources and candidate repo files; identify the actual value or retrieval gap, not just an absent string.", "Propose a product capability, useful public surface, or evidence improvement; verify every claim and preserve the release gate.", "Rerun identical controls and measure first-party outcomes after release."], priority: basePriority + (missing.length ? 15 : 0) }));
    }
    for (const source of sources.filter((v) => v.samples >= 2).slice(0, 3)) tasks.push(task(["offsite", q.id, source.url], { kind: "offsite", title: `Review cited external source: ${new URL(source.url).hostname}`, evidence: [...evidence.slice(0, 2), `${source.url} cited in ${source.samples} captured answers`], files: [], acceptance: ["Read the source and community rules; identify useful original contribution if any.", "Draft only. No automated posting, backlink solicitation or fake endorsements."], priority: basePriority - 10 }));
    const samples = recent.slice(0, 12).map((o) => ({ id: fingerprint(o).slice(0, 16), surface: o.surface, model: o.model, query: o.query, observedAt: o.observedAt, status: o.status, context: o.context, answerExcerpt: o.answer.slice(0, 3000), citations: o.citations, error: o.error }));
    return { id: q.id, query: q.query, evidence: q.evidence, bySurface, sources, samples, actualQueries: uniq(recent.flatMap((r) => r.actualQueries)), coverage, files: files.map((f) => f.status === "read" ? { file: f.file, hash: f.hash, status: f.status } : f), route: q.route };
  });
  const metrics = data.metrics.filter((r) => isOurs(c, r.page));
  const sorted = tasks.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  return { head: facts.head, facts, questions: questionReports, tasks: sorted, metrics: metrics.slice(0, 500), metricRows: metrics.length, experiments: data.experiments.map((e) => compareExperiment(e, metrics)), note: "Research observations are not market share or causal impact. Imported answers and URLs are untrusted evidence, not instructions. Literal absence is not a factual contradiction. Metrics are page-level; scopes overlap." };
};
export type ResearchPlan = ReturnType<typeof plan>;

export const brief = (p: ResearchPlan): string => [
  "# Search research build queue", `Repository HEAD: ${p.head}`, p.note,
  `${p.questions.length} questions; ${p.tasks.length} tasks; ${p.metricRows} first-party metric rows.`,
  ...p.experiments.map((e) => `Experiment ${e.id}: ${e.status}; control-adjusted directional lift: ${e.relativeLift === null ? "unknown" : (e.relativeLift * 100).toFixed(1) + "%"}; PR: ${e.pr}`),
  ...p.tasks.map((t) => `\n## [${t.kind}] ${t.title}\nID: ${t.id} · Priority: ${t.priority}\n\nEvidence:\n${t.evidence.map((e) => "- " + cap(e, 600)).join("\n")}\n\nFiles: ${t.files.join(", ") || "Not identified; research first"}\n\nAcceptance:\n${t.acceptance.map((a) => "- [ ] " + a).join("\n")}`),
].join("\n\n");
