import { z } from "zod";

export const CONFIG_FILE = "tract.research.json";
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const text = z.string().trim().min(1).max(2000);
const unique = <T>(items: T[]): T[] => [...new Set(items)];
export const httpUrl = z.string().max(4000).url().refine((v) => {
  try { const u = new URL(v); return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password; } catch { return false; }
}, "HTTP(S) URL without credentials required");
const path = z.string().min(1).max(400).refine((v) => !v.startsWith("/") && !v.includes("\\") && !v.split("/").some((p) => p === ".." || p === ".git" || p.startsWith(".env") || p === "node_modules"), "Use a repo-relative, non-secret path");
export const providerNames = ["openai-api", "gemini-api", "sonar-api", "claude-api"] as const;
export const surfaces = [...providerNames, "chatgpt-search", "google-ai-mode", "google-ai-overviews", "perplexity-web", "claude-web", "web-search"] as const;
export const Config = z.object({
  origin: httpUrl.refine((v) => new URL(v).origin === v.replace(/\/$/, ""), "Use a site origin, not a page"),
  ownedPrefixes: z.array(httpUrl).max(30).default([]),
  ownedHosts: z.array(z.string().regex(/^[a-z0-9.-]+$/i)).default([]),
  providers: z.array(z.object({ surface: z.enum(providerNames), model: z.string().regex(/^[\w.:-]+$/).max(120) })).max(4).default([]),
  questions: z.array(z.object({
    id, query: text, variants: z.array(text).max(12).default([]),
    evidence: z.object({ kind: z.enum(["search-console", "customer", "support", "community", "hypothesis"]), ref: text }),
    priority: z.number().int().min(1).max(5).default(3),
    files: z.array(path).max(12).default([]),
    route: z.string().regex(/^\/(?!\/)[^#]*$/).max(400).optional(),
    // Literal acceptance criteria, not automatically inferred factual claims.
    required: z.array(text).max(12).default([]),
  })).max(200),
  facts: z.array(z.object({ id, source: path, expected: text, targets: z.array(path).min(1).max(20) })).max(200).default([]),
  routes: z.array(z.object({ path: z.string().regex(/^\/(?!\/)[^#]*$/).max(400), required: z.array(text).min(1).max(20), file: path.optional(), table: z.boolean().default(false), jsonLd: z.boolean().default(false) })).max(200).default([]),
  maxRequests: z.number().int().min(1).max(100).default(15),
  maxAgeDays: z.number().int().min(1).max(90).default(14),
}).superRefine((c, ctx) => {
  for (const [key, keys] of Object.entries({ questions: c.questions.map((x) => x.id), facts: c.facts.map((x) => x.id), routes: c.routes.map((x) => x.path), providers: c.providers.map((x) => x.surface) })) {
    if (unique(keys).length !== keys.length) ctx.addIssue({ code: "custom", message: `Duplicate ${key}` });
  }
});
export type Config = z.output<typeof Config>;
export type Provider = Config["providers"][number];
export type Question = Config["questions"][number];

export const Citation = z.object({ url: httpUrl, title: z.string().max(1000).optional(), kind: z.enum(["cited", "retrieved", "unresolved"]).default("cited") });
export const Observation = z.object({
  questionId: id, query: text, surface: z.enum(surfaces), model: z.string().max(120).optional(),
  observedAt: z.iso.datetime({ offset: true }), status: z.enum(["ok", "no-citations", "error"]),
  answer: z.string().max(64000).default(""), citations: z.array(Citation).max(200).default([]),
  actualQueries: z.array(text).max(100).default([]), error: z.string().max(500).optional(),
  // Consumer capture is an import, not an API equivalent. Context labels must be non-personal.
  context: z.string().max(200).default("unspecified"),
}).superRefine((v, ctx) => {
  if (v.status === "ok" && (!v.answer || !v.citations.some((c) => c.kind === "cited" || c.kind === "unresolved"))) ctx.addIssue({ code: "custom", message: "An OK observation needs an answer and answer-level citations" });
  if (v.status !== "ok" && v.citations.some((c) => c.kind !== "retrieved")) ctx.addIssue({ code: "custom", message: "No-citation/error observations cannot include answer citations" });
  if (v.status === "error" && !v.error) ctx.addIssue({ code: "custom", message: "Error observations need a reason" });
});
export type Observation = z.output<typeof Observation>;
export type Citation = z.output<typeof Citation>;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
const count = z.number().int().nonnegative();
export const Metric = z.object({
  source: text, date: day, page: httpUrl, surface: z.enum(["google-generative-ai", "google-overall", "ai-referral", "other"]),
  clicks: count.optional(), impressions: count.optional(), visits: count.optional(), activations: count.optional(), revenue: z.number().nonnegative().optional(), currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  verifiedBotHits: count.optional(), unverifiedBotHits: count.optional(),
}).refine((v) => v.revenue === undefined || !!v.currency, "Revenue needs currency");
export type Metric = z.output<typeof Metric>;

export const queries = (q: Question): string[] => unique([q.query, ...q.variants]);
export const isOurs = (c: Config, url: string): boolean => {
  const host = new URL(url).hostname.toLowerCase();
  const hosts = c.ownedPrefixes.length ? c.ownedHosts : [new URL(c.origin).hostname, ...c.ownedHosts];
  if (hosts.map((x) => x.toLowerCase()).includes(host)) return true;
  const target = new URL(url);
  return c.ownedPrefixes.some((p) => { const base = new URL(p); const path = base.pathname.replace(/\/$/, ""); return target.origin === base.origin && (target.pathname === path || target.pathname.startsWith(path + "/")); });
};
export const assertObservation = (config: Config, input: unknown): Observation => {
  const o = Observation.parse(input);
  const q = config.questions.find((q) => q.id === o.questionId);
  if (!q || !queries(q).includes(o.query)) throw new Error("Observation must match a configured question and exact query.");
  if (Date.parse(o.observedAt) > Date.now() + 60_000) throw new Error("Observation is dated in the future.");
  return o;
};

// A shipped intervention and a stated comparison, never inferred attribution.
export const Experiment = z.object({
  id, taskId: z.string().regex(/^[a-f0-9]{16}$/), revision: z.string().regex(/^[a-f0-9]{7,64}$/), pr: httpUrl,
  shipped: day, beforeStart: day, beforeEnd: day, afterStart: day, afterEnd: day,
  source: text, surface: Metric.shape.surface,
  treatment: z.array(httpUrl).min(1).max(50), control: z.array(httpUrl).min(1).max(50),
  measure: z.enum(["clicks", "impressions", "visits", "activations"]),
}).superRefine((e, ctx) => {
  if (!(e.beforeStart <= e.beforeEnd && e.beforeEnd < e.shipped && e.shipped <= e.afterStart && e.afterStart <= e.afterEnd)) ctx.addIssue({ code: "custom", message: "Use nonoverlapping before and after windows around the ship date." });
  if (Date.parse(e.beforeEnd) - Date.parse(e.beforeStart) !== Date.parse(e.afterEnd) - Date.parse(e.afterStart)) ctx.addIssue({ code: "custom", message: "Comparison windows must be the same length." });
  if (new Set([...e.treatment, ...e.control]).size !== e.treatment.length + e.control.length) ctx.addIssue({ code: "custom", message: "Treatment and control pages must be unique and disjoint." });
});
export type Experiment = z.output<typeof Experiment>;

// Proposed probes, not discovered human demand or internal provider fan-out.
export const fanout = (c: Config) => c.questions.map((q) => ({
  questionId: q.id, query: q.query, current: queries(q),
  proposed: [
    `What are the practical steps for this need: ${q.query}`,
    `What alternatives solve this need, and what are the tradeoffs: ${q.query}`,
    `What does solving this need cost, and what constraints matter: ${q.query}`,
    `What verifiable evidence or working examples would help answer: ${q.query}`,
  ].filter((x) => x.length <= 2000 && !queries(q).includes(x)),
  note: "Generated research probes; not real search queries unless subsequently observed.",
}));
