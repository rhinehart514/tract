import { pageText } from "../previews.ts";
import { cacheWrite, fingerprint, type RouteResult } from "./cache.ts";
import { type Config } from "./model.ts";
import { has } from "./repo.ts";

export const routeKey = (c: Config, r: Config["routes"][number], origin = c.origin) => fingerprint([origin, r]);
export const inspectHtml = (html: string, rule: Config["routes"][number], headers: Headers): string[] => {
  const content = pageText(html.replace(/<(\w+)\b[^>]*(?:\s(?:hidden|aria-hidden=["']true["']))[^>]*>[\s\S]*?<\/\1\s*>/gi, ""));
  const problems = rule.required.filter((phrase) => !has(content, phrase)).map((phrase) => `Raw HTML missing expected visible text: ${phrase}`);
  if (/noindex/i.test(headers.get("x-robots-tag") ?? "") || /<meta\b[^>]*name=["'](?:robots|googlebot)["'][^>]*content=["'][^"']*noindex/i.test(html) || /<meta\b[^>]*content=["'][^"']*noindex[^"']*["'][^>]*name=["'](?:robots|googlebot)["']/i.test(html)) problems.push("Page declares noindex");
  if (rule.table && !/<table\b/i.test(html.replace(/<script\b[\s\S]*?<\/script>/gi, ""))) problems.push("Expected HTML table not found");
  if (rule.jsonLd) {
    const valid = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].some((m) => {
      try { const v: unknown = JSON.parse(m[1] ?? ""); return !!v && typeof v === "object"; } catch { return false; }
    });
    if (!valid) problems.push("Expected parseable JSON-LD not found");
  }
  return problems;
};
const maxBytes = 2_000_000;
const bodyOf = async (r: Response): Promise<string> => {
  if (!r.body) return "";
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, data = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("HTML exceeded 2 MB");
      data += decoder.decode(value, { stream: true });
    }
    return data + decoder.decode();
  } finally { await reader.cancel(); }
};

export const checkRoutes = async (repo: string, c: Config, origin = c.origin, fetcher: typeof fetch = fetch): Promise<RouteResult[]> => {
  const base = new URL(origin);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.origin !== origin.replace(/\/$/, "")) throw new Error("Expected HTTP(S) origin.");
  const results: RouteResult[] = [];
  for (const rule of c.routes) {
    const url = new URL(rule.path, base);
    if (url.origin !== base.origin) throw new Error("Route left the configured origin");
    const start = Date.now();
    const info = { path: rule.path, url: url.href, at: new Date().toISOString(), configHash: routeKey(c, rule, origin) };
    let result: RouteResult;
    try {
      const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "user-agent": "tract-research/1.0", accept: "text/html" } });
      const problems = response.ok && /text\/html/i.test(response.headers.get("content-type") ?? "") ? inspectHtml(await bodyOf(response), rule, response.headers) : [`Expected a public HTML 2xx response; received HTTP ${response.status}`];
      result = { ...info, elapsedMs: Date.now() - start, status: problems.length ? "fail" : "pass", problems };
    } catch { result = { ...info, elapsedMs: Date.now() - start, status: "error", problems: ["Fetch failed, timed out, or exceeded response limit; not evidence of missing content."] }; }
    results.push(result);
  }
  cacheWrite(repo, { routes: results });
  return results;
};
