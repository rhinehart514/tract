import { z } from "zod";
import { Citation, Observation, queries, type Config, type Observation as Row, type Provider } from "./model.ts";
import { cacheWrite, readCache } from "./cache.ts";

const object = z.record(z.string(), z.unknown());
const fields = (v: unknown): Record<string, unknown> => object.safeParse(v).data ?? {};
const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const s = (v: unknown): string => typeof v === "string" ? v : "";
const strs = (v: unknown): string[] => arr(v).filter((x): x is string => typeof x === "string");
const citation = (url: unknown, title?: unknown, kind: "cited" | "retrieved" | "unresolved" = "cited") => {
  const r = Citation.safeParse({ url, title: s(title) || undefined, kind });
  return r.success ? [r.data] : [];
};

// Parse only provider citation fields, not arbitrary links inside generated prose.
export const parseAnswer = (surface: Provider["surface"], raw: unknown) => {
  const r = fields(raw);
  let answer = "";
  let citations: z.output<typeof Citation>[] = [];
  let actualQueries: string[] = [];
  if (surface === "openai-api") {
    for (const item of arr(r.output).map(fields)) {
      if (item.type === "web_search_call") {
        const action = fields(item.action);
        if (action.type === "search") actualQueries.push(...strs(action.queries), ...(s(action.query) ? [s(action.query)] : []));
        for (const source of arr(action.sources).map(fields)) citations.push(...citation(source.url, source.title, "retrieved"));
      }
      if (item.type !== "message") continue;
      for (const part of arr(item.content).map(fields)) {
        if (part.type !== "output_text") continue;
        answer += s(part.text) + "\n";
        for (const a of arr(part.annotations).map(fields)) if (a.type === "url_citation") citations.push(...citation(a.url, a.title));
      }
    }
  } else if (surface === "claude-api") {
    for (const part of arr(r.content).map(fields)) {
      if (part.type === "server_tool_use" && part.name === "web_search") {
        const q = s(fields(part.input).query);
        if (q) actualQueries.push(q);
      }
      if (part.type !== "text") continue;
      answer += s(part.text) + "\n";
      for (const a of arr(part.citations).map(fields)) if (a.type === "web_search_result_location") citations.push(...citation(a.url, a.title));
    }
  } else if (surface === "gemini-api") {
    const candidate = fields(arr(r.candidates)[0]);
    answer = arr(fields(candidate.content).parts).map(fields).map((v) => s(v.text)).join("\n");
    const meta = fields(candidate.groundingMetadata);
    actualQueries = strs(meta.webSearchQueries);
    const used = new Set(arr(meta.groundingSupports).map(fields).flatMap((x) => arr(x.groundingChunkIndices)));
    for (const [i, chunk] of arr(meta.groundingChunks).map(fields).entries()) {
      const web = fields(chunk.web);
      // Gemini sometimes supplies a Google redirect rather than the target URL.
      const opaque = /grounding-api-redirect/i.test(s(web.uri));
      citations.push(...citation(web.uri, web.title, used.has(i) ? opaque ? "unresolved" : "cited" : "retrieved"));
    }
  } else {
    answer = s(fields(fields(arr(r.choices)[0]).message).content);
    citations = [...arr(r.citations).flatMap((url) => citation(url)), ...arr(r.search_results).map(fields).flatMap((a) => citation(a.url, a.title, "retrieved"))];
  }
  const seen = new Set<string>();
  citations = citations.filter((c) => {
    const key = `${c.kind}:${c.url}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  return { answer: answer.trim().slice(0, 64000), citations: citations.slice(0, 200), actualQueries: [...new Set(actualQueries)].slice(0, 100) };
};

export type Fetcher = typeof fetch;
const keyFor = (provider: Provider["surface"]): string | undefined => {
  if (provider === "openai-api") return process.env.OPENAI_API_KEY;
  if (provider === "claude-api") return process.env.ANTHROPIC_API_KEY;
  if (provider === "gemini-api") return process.env.GEMINI_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? process.env.GOOGLE_API_KEY;
  return process.env.PERPLEXITY_API_KEY;
};
const endpoint = (p: Provider, key: string, query: string) => {
  let url: string;
  let headers: Record<string, string> = { "content-type": "application/json", authorization: `Bearer ${key}` };
  let body: unknown;
  if (p.surface === "openai-api") {
    url = "https://api.openai.com/v1/responses";
    body = { model: p.model, input: query, tools: [{ type: "web_search" }], tool_choice: "required", max_tool_calls: 3, max_output_tokens: 3000, store: false };
  } else if (p.surface === "gemini-api") {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:generateContent`;
    headers = { "content-type": "application/json", "x-goog-api-key": key };
    body = { contents: [{ parts: [{ text: query }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 3000 } };
  } else if (p.surface === "claude-api") {
    url = "https://api.anthropic.com/v1/messages";
    headers = { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" };
    body = { model: p.model, max_tokens: 3000, messages: [{ role: "user", content: query }], tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }] };
  } else {
    url = "https://api.perplexity.ai/chat/completions";
    body = { model: p.model, messages: [{ role: "user", content: query }], max_tokens: 3000 };
  }
  return { url, headers, body };
};

export const collectOne = async (p: Provider, questionId: string, query: string, key: string, fetcher: Fetcher = fetch): Promise<Row> => {
  const base = { questionId, query, surface: p.surface, model: p.model, observedAt: new Date().toISOString(), context: "API; no personalized consumer session" };
  const { url, headers, body } = endpoint(p, key, query);
  try {
    const res = await fetcher(url, { method: "POST", headers, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = parseAnswer(p.surface, await res.json());
    // Only resolve the documented Google grounding redirect host, and never follow its destination.
    // A missing Location leaves the link unresolved instead of attributing it to Google or our site.
    if (p.surface === "gemini-api") {
      for (const c of parsed.citations.filter((c) => c.kind === "unresolved").slice(0, 20)) {
        const u = new URL(c.url);
        if (u.protocol !== "https:" || u.hostname !== "vertexaisearch.cloud.google.com" || !u.pathname.startsWith("/grounding-api-redirect/")) continue;
        try {
          const response = await fetcher(u, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(5000) });
          const location = response.headers.get("location");
          if (response.status >= 300 && response.status < 400 && location) {
            const target = Citation.safeParse({ url: location, title: c.title, kind: "cited" });
            if (target.success && new URL(target.data.url).hostname !== u.hostname) { c.url = target.data.url; c.kind = "cited"; }
          }
        } catch { /* keep unresolved */ }
      }
    }
    const hasCitations = parsed.citations.some((c) => c.kind !== "retrieved");
    if (!parsed.answer) throw new Error("Provider did not return an answer");
    return Observation.parse({ ...base, ...parsed, status: hasCitations ? "ok" : "no-citations" });
  } catch (e) {
    // A provider may echo credentials or request text in errors; only emit safe status codes.
    const message = e instanceof Error && /^(HTTP \d{3}|Provider did not return an answer)$/.test(e.message) ? e.message : "Provider request or response validation failed";
    return Observation.parse({ ...base, status: "error", error: message });
  }
};

export const collect = async (repo: string, c: Config, force = false, fetcher: Fetcher = fetch) => {
  const old = readCache(repo).observations;
  const results: Row[] = [];
  const missing: string[] = [];
  let cached = 0, deferred = 0;
  const jobs = c.questions.flatMap((q) => queries(q).flatMap((query) => c.providers.map((provider) => ({ q, query, provider }))));
  const last = (job: (typeof jobs)[number]) => Math.max(0, ...old.filter((o) => o.surface === job.provider.surface && o.model === job.provider.model && o.questionId === job.q.id && o.query === job.query).map((o) => Date.parse(o.observedAt)));
  jobs.sort((a, b) => last(a) - last(b) || b.q.priority - a.q.priority);
  for (const { q, query, provider } of jobs) {
    const key = keyFor(provider.surface);
    if (!key) {
      if (!missing.includes(provider.surface)) missing.push(provider.surface);
      continue;
    }
    if (!force && old.some((o) => o.surface === provider.surface && o.model === provider.model && o.questionId === q.id && o.query === query && o.status !== "error" && Date.parse(o.observedAt) > Date.now() - c.maxAgeDays * 86_400_000)) { cached++; continue; }
    if (results.length >= c.maxRequests) { deferred++; continue; }
    const result = await collectOne(provider, q.id, query, key, fetcher);
    cacheWrite(repo, { observations: [result] });
    results.push(result);
  }
  return { attempted: results.length, cached, deferred, missing, errors: results.filter((r) => r.status === "error").map((r) => ({ questionId: r.questionId, surface: r.surface, error: r.error })), observations: results.map((r) => ({ questionId: r.questionId, surface: r.surface, status: r.status, citations: r.citations.length })) };
};
