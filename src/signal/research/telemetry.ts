import { z } from "zod";
import { cacheWrite } from "./cache.ts";
import { Experiment, type Experiment as ExperimentRow, Metric, isOurs, type Config, type Metric as Row } from "./model.ts";

export const importMetrics = (repo: string, c: Config, raw: unknown): number => {
  const rows = z.array(Metric).max(100_000).parse(raw);
  for (const m of rows) if (!isOurs(c, m.page)) throw new Error("Metric page is not on an owned host");
  cacheWrite(repo, { metrics: rows });
  return rows.length;
};

const GscRows = z.object({ rows: z.array(z.object({ keys: z.tuple([z.string(), z.string()]), clicks: z.number().int().nonnegative(), impressions: z.number().int().nonnegative() })).optional() });
export const pullGsc = async (repo: string, c: Config, property: string, startDate: string, endDate: string, fetcher: typeof fetch = fetch) => {
  const key = process.env.GSC_ACCESS_TOKEN;
  if (!key) throw new Error("Set GSC_ACCESS_TOKEN to a short-lived Search Console read-only OAuth access token.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || startDate > endDate) throw new Error("Use an ordered YYYY-MM-DD range.");
  const rows: Row[] = [];
  let truncated = false;
  for (const scope of ["overall", "generativeAi"] as const) {
    for (let startRow = 0; startRow < 100_000; startRow += 25_000) {
      // No query or position for generativeAi. Page/date aggregates aren't citation observations.
      const response = await fetcher(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, { method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ startDate, endDate, type: "web", scope, dimensions: ["date", "page"], rowLimit: 25000, startRow, dataState: "final" }) });
      if (!response.ok) throw new Error(`Search Console ${scope}: HTTP ${response.status}; check property access and scope availability.`);
      const batch = GscRows.parse(await response.json()).rows ?? [];
      rows.push(...batch.map((r) => Metric.parse({ source: `gsc:${property}`, date: r.keys[0], page: r.keys[1], surface: scope === "overall" ? "google-overall" : "google-generative-ai", clicks: r.clicks, impressions: r.impressions })));
      if (batch.length < 25000) break;
      if (startRow === 75000) truncated = true;
    }
  }
  return { rows: importMetrics(repo, c, rows), truncated, note: "Search Console may omit low-volume rows. Overall includes generative AI; do not sum the scopes." };
};

export const importExperiments = (repo: string, c: Config, raw: unknown): number => {
  const rows = z.array(Experiment).max(1000).parse(raw);
  if (rows.some((e) => [...e.treatment, ...e.control].some((p) => !isOurs(c, p)))) throw new Error("Experiment page is not on an owned host");
  cacheWrite(repo, { experiments: rows });
  return rows.length;
};
export const compareExperiment = (e: ExperimentRow, metrics: Row[]) => {
  const relevant = metrics.filter((r) => r.source === e.source && r.surface === e.surface);
  const window = (pages: string[], start: string, end: string) => {
    const expected = pages.length * (1 + (Date.parse(end) - Date.parse(start)) / 86_400_000);
    const observed = relevant.filter((r) => pages.includes(r.page) && r.date >= start && r.date <= end && r[e.measure] !== undefined);
    return { expected, observed: observed.length, total: observed.reduce((n, r) => n + (r[e.measure] ?? 0), 0) };
  };
  const t0 = window(e.treatment, e.beforeStart, e.beforeEnd), t1 = window(e.treatment, e.afterStart, e.afterEnd);
  const c0 = window(e.control, e.beforeStart, e.beforeEnd), c1 = window(e.control, e.afterStart, e.afterEnd);
  const complete = [t0, t1, c0, c1].every((w) => w.expected === w.observed);
  const relativeLift = complete && t0.total > 0 && c0.total > 0 && c1.total > 0 ? (t1.total / t0.total) / (c1.total / c0.total) - 1 : null;
  return { id: e.id, taskId: e.taskId, pr: e.pr, revision: e.revision, measure: e.measure, treatment: { before: t0, after: t1 }, control: { before: c0, after: c1 }, relativeLift, status: relativeLift === null ? "insufficient-data" : "directional", note: "Not causal; missing rows are not assumed to be zero. Verify comparable controls and other changes." };
};
