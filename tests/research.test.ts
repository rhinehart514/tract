import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Config, assertObservation, isOurs, fanout, type Config as Settings } from "../src/signal/research/model.ts";
import { cacheWrite, readCache } from "../src/signal/research/cache.ts";
import { collect, collectOne, parseAnswer } from "../src/signal/research/providers.ts";
import { repoFacts, fileEvidence } from "../src/signal/research/repo.ts";
import { checkRoutes, inspectHtml } from "../src/signal/research/health.ts";
import { plan } from "../src/signal/research/plan.ts";
import { pullGsc, importMetrics } from "../src/signal/research/telemetry.ts";
import { researchCli } from "../src/signal/research/cli.ts";

let root: string, repo: string, config: Settings;
const save = (file: string, value: string) => writeFileSync(join(repo, file), value);
const evidence = { kind: "customer", ref: "dated interview #1" } as const;
const observation = (overrides: Record<string, unknown> = {}) => ({
  questionId: "jobs", query: "Find jobs without a degree", surface: "chatgpt-search", observedAt: new Date().toISOString(), status: "ok", answer: "Sample answer", citations: [{ url: "https://rival.example/jobs" }], ...overrides,
});
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "tract-research-"));
  repo = join(root, "repo");
  execFileSync("git", ["init", "-q", repo]);
  vi.stubEnv("TRACT_STORE", join(root, "store.pg"));
  save("package.json", '{"price":"$29"}');
  save("README.md", "Price: $49");
  execFileSync("git", ["add", "."], { cwd: repo });
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "fixture"], { cwd: repo });
  config = Config.parse({
    origin: "https://ours.example", questions: [{ id: "jobs", query: "Find jobs without a degree", evidence, files: ["README.md"], route: "/jobs", required: ["No degree"] }],
    facts: [{ id: "price", source: "package.json", expected: "$29", targets: ["README.md"] }],
    routes: [{ path: "/jobs", required: ["No degree"], file: "README.md", table: true }],
    providers: [{ surface: "openai-api", model: "test-model" }], maxRequests: 1,
  });
  save("tract.research.json", JSON.stringify(config));
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(root, { recursive: true, force: true }); });

describe("search research", () => {
  it("does not count other projects on a shared host, and labels proposed fan-out", () => {
    const shared = Config.parse({ ...config, origin: "https://github.com", ownedPrefixes: ["https://github.com/owner/repo"] });
    expect(isOurs(shared, "https://github.com/owner/repo/blob/main/README.md")).toBe(true);
    expect(isOurs(shared, "https://github.com/owner/repo-fake")).toBe(false);
    expect(isOurs(shared, "https://github.com/other/repo")).toBe(false);
    expect(fanout(shared)[0]?.proposed).toHaveLength(4);
    expect(fanout(shared)[0]?.note).toMatch(/not real search queries/);
  });
  it("checks canonical fact and target separately, and drops the task on repair", () => {
    expect(repoFacts(repo, config).issues).toMatchObject([{ kind: "missing-literal", file: "README.md" }]);
    expect(plan(repo, config).tasks).toContainEqual(expect.objectContaining({ kind: "code" }));
    save("README.md", "Price: $29");
    expect(repoFacts(repo, config).issues).toEqual([]);
    save("package.json", '{"price":"$39"}');
    expect(repoFacts(repo, config).issues).toMatchObject([{ kind: "source-changed", file: "package.json" }]);
    expect(plan(repo, config).tasks.find((t) => t.title.includes("source"))?.kind).toBe("investigate");
  });
  it("fails closed on paths outside a repo, including symlinks", () => {
    writeFileSync(join(root, "secret.txt"), "secret");
    symlinkSync(join(root, "secret.txt"), join(repo, "redirect.txt"));
    expect(fileEvidence(repo, "redirect.txt").status).toBe("unavailable");
    expect(fileEvidence(repo, "../secret.txt").status).toBe("unavailable");
    expect(Config.safeParse({ ...config, facts: [{ id: "bad", source: ".env", expected: "secret", targets: ["README.md"] }] }).success).toBe(false);
  });
  it("unmeasured, no-citations and provider errors are not citation gaps", () => {
    expect(plan(repo, config).tasks.find((t) => t.title.includes("Find jobs"))?.kind).toBe("collect");
    const no = assertObservation(config, observation({ status: "no-citations", citations: [{ url: "https://rival.example/jobs", kind: "retrieved" }] }));
    const err = assertObservation(config, observation({ status: "error", error: "timeout", citations: [] }));
    cacheWrite(repo, { observations: [no, err, err] });
    expect(readCache(repo).observations).toHaveLength(2);
    expect(plan(repo, config).questions[0]?.bySurface[0]).toMatchObject({ answerCitations: 0, errors: 1 });
    expect(plan(repo, config).tasks.find((t) => t.title.includes("Find jobs"))?.kind).toBe("collect");
  });
  it("keeps surfaces distinct and only repeated cited links become off-site briefs", () => {
    const other = assertObservation(config, observation());
    const own = assertObservation(config, observation({ surface: "openai-api", citations: [{ url: "https://ours.example/jobs" }] }));
    const repeat = assertObservation(config, observation({ observedAt: new Date(Date.now() - 1000).toISOString() }));
    cacheWrite(repo, { observations: [other, own, repeat] });
    const p = plan(repo, config);
    expect(p.questions[0]?.bySurface).toEqual(expect.arrayContaining([expect.objectContaining({ surface: "chatgpt-search", ownCitations: 0, answerCitations: 2 }), expect.objectContaining({ surface: "openai-api", ownCitations: 1, answerCitations: 1 })]));
    expect(p.tasks).toContainEqual(expect.objectContaining({ kind: "offsite" }));
    expect(p.tasks.find((t) => t.title.includes("Find jobs"))?.kind).toBe("investigate");
    expect(() => assertObservation(config, observation({ query: "invented" }))).toThrow();
    expect(() => assertObservation(config, observation({ status: "no-citations" }))).toThrow();
  });
  it("does not treat an opaque grounding redirect or plain answer link as resolved citation", () => {
    const gemini = parseAnswer("gemini-api", { candidates: [{ content: { parts: [{ text: "answer" }] }, groundingMetadata: { webSearchQueries: ["real sub-query"], groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc" } }, { web: { uri: "https://ours.example/jobs" } }], groundingSupports: [{ groundingChunkIndices: [0] }] } }] });
    expect(gemini.citations.map((c) => c.kind)).toEqual(["unresolved", "retrieved"]);
    expect(gemini.actualQueries).toEqual(["real sub-query"]);
    expect(parseAnswer("openai-api", { output: [{ type: "message", content: [{ type: "output_text", text: "https://ours.example/jobs", annotations: [] }] }] }).citations).toHaveLength(0);
    expect(parseAnswer("claude-api", { content: [{ type: "text", text: "answer", citations: [{ type: "web_search_result_location", url: "https://ours.example/jobs", title: "Jobs" }] }] }).citations).toMatchObject([{ kind: "cited" }]);
    expect(parseAnswer("sonar-api", { choices: [{ message: { content: "answer" } }], citations: ["https://ours.example/jobs"], search_results: [{ url: "https://rival.example" }] }).citations.map((c) => c.kind)).toEqual(["cited", "retrieved"]);
  });
  it("persists independently, caps requests, and reuses fresh cached samples", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-secret");
    const mock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: "answer", annotations: [{ type: "url_citation", url: "https://ours.example/jobs" }] }] }] })));
    config.questions[0]?.variants.push("Other query");
    expect(await collect(repo, config, false, mock)).toMatchObject({ attempted: 1, deferred: 1 });
    expect(await collect(repo, config, false, mock)).toMatchObject({ attempted: 1, cached: 1 });
    expect(await collect(repo, config, false, mock)).toMatchObject({ attempted: 0, cached: 2 });
    expect(mock).toHaveBeenCalledTimes(2);
    const provider = config.providers[0]; if (!provider) throw new Error("missing fixture provider");
    const broken = await collectOne(provider, "jobs", "Find jobs without a degree", "test-secret", async () => { throw new Error("test-secret"); });
    expect(broken.status).toBe("error");
    expect(JSON.stringify(broken)).not.toContain("test-secret");
  });
  it("checks raw HTML, does not count text in scripts, and rejects redirects", async () => {
    const rule = config.routes[0]; if (!rule) throw new Error("missing fixture route");
    expect(inspectHtml('<script>const answer="No degree"</script><main>Loading</main>', rule, new Headers())).toHaveLength(2);
    const failed = await checkRoutes(repo, config, undefined, async () => new Response("<div>Loading</div>", { headers: { "content-type": "text/html" } }));
    expect(failed[0]?.status).toBe("fail");
    expect(plan(repo, config).tasks).toContainEqual(expect.objectContaining({ kind: "code", title: "Fix public retrieval of /jobs" }));
    const passed = await checkRoutes(repo, config, undefined, async () => new Response("<main><table><tr><td>No degree</td></tr></table></main>", { headers: { "content-type": "text/html" } }));
    expect(passed[0]?.status).toBe("pass");
    expect(inspectHtml("<table>No degree</table>", rule, new Headers({ "x-robots-tag": "noindex" }))).toContain("Page declares noindex");
    expect((await checkRoutes(repo, config, undefined, async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/" } })))[0]?.status).toBe("fail");
  });
  it("pulls GSC scopes separately; no query/position, upserts daily metrics", async () => {
    vi.stubEnv("GSC_ACCESS_TOKEN", "test-secret");
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ rows: [{ keys: ["2026-12-01", "https://ours.example/jobs"], clicks: 2, impressions: 20 }] })));
    expect(await pullGsc(repo, config, "sc-domain:ours.example", "2026-12-01", "2026-12-02", fetcher)).toMatchObject({ rows: 2, truncated: false });
    const calls = fetcher.mock.calls.map((call) => JSON.parse(String(call[1]?.body)) as unknown);
    expect(calls).toEqual([expect.objectContaining({ scope: "overall", dimensions: ["date", "page"] }), expect.objectContaining({ scope: "generativeAi", dimensions: ["date", "page"] })]);
    await pullGsc(repo, config, "sc-domain:ours.example", "2026-12-01", "2026-12-02", fetcher);
    expect(readCache(repo).metrics).toHaveLength(2);
    expect(() => importMetrics(repo, config, [{ source: "test", date: "2026-12-01", page: "https://evil.example/", surface: "ai-referral", activations: 1 }])).toThrow("not on an owned host");
  });
  it("runs CLI checks and queue against a disposable repository", async () => {
    const lines: string[] = [];
    expect(await researchCli(repo, ["facts"], (x) => lines.push(x))).toBe(1);
    expect(await researchCli(repo, ["queue"], (x) => lines.push(x))).toBe(0);
    expect(lines.join("\n")).toContain("Reconcile price in README.md");
    await expect(researchCli(repo, ["collect"], () => {})).rejects.toThrow("--live");
  });
});

describe("closed-loop comparisons and legacy ops", () => {
  it("reports insufficient evidence until all daily treatment and control rows are present", async () => {
    const { Experiment } = await import("../src/signal/research/model.ts");
    const { compareExperiment } = await import("../src/signal/research/telemetry.ts");
    const e = Experiment.parse({ id: "test", taskId: "0123456789abcdef", revision: "abcdef0", pr: "https://github.com/example/repo/pull/1", shipped: "2026-12-02", beforeStart: "2026-12-01", beforeEnd: "2026-12-01", afterStart: "2026-12-02", afterEnd: "2026-12-02", source: "gsc:test", surface: "google-generative-ai", treatment: ["https://ours.example/jobs"], control: ["https://ours.example/events"], measure: "clicks" });
    const rows = [ { date: "2026-12-01", page: "https://ours.example/jobs", clicks: 10 }, { date: "2026-12-02", page: "https://ours.example/jobs", clicks: 30 }, { date: "2026-12-01", page: "https://ours.example/events", clicks: 10 }, { date: "2026-12-02", page: "https://ours.example/events", clicks: 20 } ].map((m) => ({ ...m, source: e.source, surface: e.surface }));
    expect(compareExperiment(e, rows.slice(0, 3))).toMatchObject({ status: "insufficient-data", relativeLift: null });
    expect(compareExperiment(e, rows)).toMatchObject({ status: "directional", relativeLift: 0.5 });
    cacheWrite(repo, { experiments: [e], metrics: rows });
    expect(plan(repo, config).experiments[0]).toMatchObject({ status: "directional", relativeLift: 0.5 });
  });
  it("never upgrades legacy panel grounding results to actual answer citations", async () => {
    const { fromOpsPanel } = await import("../src/signal/research/ops.ts");
    const result = fromOpsPanel(config, { summary: { id: "example", date: "2026-01-01", model: "test" }, results: [{ prompt: "Find jobs without a degree", run: 1, answer: "answer", sources: [{ url: "https://ours.example/jobs", title: "jobs" }] }] });
    expect(result[0]).toMatchObject({ status: "no-citations", citations: [{ kind: "retrieved" }] });
  });
});

it("uses the actual MCP proposal gate, with duplicate suppression and no PR start", async () => {
  const { createGtm } = await import("../src/app.ts");
  const { memoryStore } = await import("../src/shared/store.ts");
  const { buildServer } = await import("../src/mcp/server.ts");
  save("research.tract", "tract: 1\nproduct: research\nname: Research Fixture\npromise: Search-backed development\nbuyer: founders\n");
  const gtm = await createGtm(await memoryStore());
  try {
    await gtm.truth.register(repo);
    const server = buildServer(gtm);
    type Tool = { handler: (args: Record<string, unknown>) => Promise<unknown> };
    const tools = (server as unknown as { _registeredTools: Record<string, Tool> })._registeredTools;
    const get = tools.get_search_research, propose = tools.propose_search_change;
    if (!get || !propose) throw new Error("Missing research tool registrations");
    const result = await get.handler({ product: "research", offset: 0, limit: 10 });
    expect(JSON.stringify(result)).toContain("Reconcile price in README.md");
    const code = plan(repo, config).tasks.find((t) => t.kind === "code");
    if (!code) throw new Error("Missing code task");
    const args = { product: "research", task_id: code.id, agent: "test" };
    await propose.handler(args);
    await propose.handler(args);
    const changes = await gtm.changes.list("research");
    expect(changes).toHaveLength(1);
    expect(changes[0]?.status).toBe("proposed");
    expect(changes[0]?.pr).toBeNull();
    save("README.md", "Price: $29");
    await expect(propose.handler(args)).rejects.toThrow();
  } finally { await gtm.close(); }
});
