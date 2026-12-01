// The web-crawler adapter for market snapshots. It turns a competitor's page into
// a small, comparable record (title, headline, description, prices, claims) and
// diffs it against the last snapshot. Snapshots are never edited, only appended.

import { createHash } from "node:crypto";
import type { MarketSnapshot, SnapshotChange } from "../core/types.ts";
import { json, num, str, type Row } from "../shared/sql.ts";

export interface Extract {
  title: string;
  headline: string;
  description: string;
  prices: string[];
  claims: string[];
}

const clean = (h: string): string =>
  h
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

export const extract = (html: string): Extract => {
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ");
  const first = (re: RegExp): string => clean(re.exec(body)?.[1] ?? "");
  const headings = [...body.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map((m) => clean(m[1] ?? "")).filter((t) => t.length > 3 && t.length < 160);
  const text = clean(body);
  return {
    title: first(/<title[^>]*>([\s\S]*?)<\/title>/i),
    headline: first(/<h1[^>]*>([\s\S]*?)<\/h1>/i),
    description: clean(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i.exec(body)?.[1] ?? /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i.exec(body)?.[1] ?? ""),
    prices: [...new Set(text.match(/[$€£]\s?\d[\d,]*(?:\.\d{2})?(?:\s?\/\s?(?:mo|month|yr|year|user|seat|site))?/gi) ?? [])].slice(0, 12),
    claims: [...new Set(headings)].slice(0, 12),
  };
};

export const hashOf = (e: Extract): string => createHash("sha256").update(JSON.stringify(e)).digest("hex").slice(0, 16);

export const diff = (before: Extract | null, after: Extract): SnapshotChange[] => {
  if (!before) return [];
  const out: SnapshotChange[] = [];
  for (const f of ["title", "headline", "description"] as const) if (before[f] !== after[f]) out.push({ field: f, before: before[f], after: after[f] });
  for (const f of ["prices", "claims"] as const) {
    const a = before[f].join(" · ");
    const b = after[f].join(" · ");
    if (a !== b) out.push({ field: f, before: a, after: b });
  }
  return out;
};

export const fetchPage = async (url: string): Promise<string> => {
  const res = await fetch(url, { headers: { "user-agent": "gtm-market-snapshot (+local)" }, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.text();
};

export const toSnapshot = (r: Row): MarketSnapshot => ({
  id: num(r.id),
  product: str(r.product),
  url: str(r.url),
  capturedAt: str(r.captured_at),
  title: str(r.title),
  headline: str(r.headline),
  description: str(r.description),
  prices: json<string[]>(r.prices, []),
  claims: json<string[]>(r.claims, []),
  diff: json<SnapshotChange[]>(r.diff, []),
});
