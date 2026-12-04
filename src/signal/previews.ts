// The link-preview adapter: what a surface looks like to someone who meets it
// (title, description, share image). Cached per URL; refreshed on request.

import type { SurfacePreview } from "../core/types.ts";
import { str, strOrNull, type Row, type Sql } from "../shared/sql.ts";

const fetchPage = async (url: string): Promise<string> => {
  const res = await fetch(url, { headers: { "user-agent": "tract-link-preview (+local)" }, redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.text();
};

const meta = (html: string, key: string): string | null => {
  const a = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']*)["']`, "i").exec(html)?.[1];
  const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${key}["']`, "i").exec(html)?.[1];
  return a ?? b ?? null;
};
const unescape = (s: string): string => s.replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

export const readPreview = (url: string, html: string): Omit<SurfacePreview, "fetchedAt"> => {
  const title = meta(html, "og:title") ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  const description = meta(html, "og:description") ?? meta(html, "description") ?? "";
  const img = meta(html, "og:image") ?? meta(html, "twitter:image");
  return { url, title: unescape(title), description: unescape(description), image: img ? new URL(img, url).toString() : null };
};

export interface Previews {
  get(url: string): SurfacePreview | null;
  all(): SurfacePreview[];
  refresh(url: string): Promise<SurfacePreview>;
}

export const createPreviews = (db: Sql, fetchHtml: (url: string) => Promise<string> = fetchPage): Previews => {
  const toPreview = (r: Row): SurfacePreview => ({ url: str(r.url), title: str(r.title), description: str(r.description), image: strOrNull(r.image), fetchedAt: str(r.fetched_at) });
  const get = (url: string) => {
    const r = db.one("select * from surface_previews where url = ?", url);
    return r ? toPreview(r) : null;
  };
  return {
    get,
    all: () => db.all("select * from surface_previews").map(toPreview),
    async refresh(url) {
      const p = readPreview(url, await fetchHtml(url));
      db.run(
        "insert into surface_previews (url, title, description, image, fetched_at) values (?, ?, ?, ?, datetime('now')) on conflict(url) do update set title = excluded.title, description = excluded.description, image = excluded.image, fetched_at = excluded.fetched_at",
        p.url,
        p.title,
        p.description,
        p.image,
      );
      return get(url) as SurfacePreview;
    },
  };
};
