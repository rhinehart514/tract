// Page snapshots: what a page says and how it looks to someone who meets it (title, description,
// share image). Each distinct version is kept as evidence, so earlier versions survive and two can
// be compared; "the page now" is just the latest one. Link previews on page cards and proof that
// rests on a page both read from here.
//
// The text comes from a small dependency-free extractor. Playwright's ariaSnapshot() is the planned
// upgrade: it renders JavaScript and gives a stable outline made for comparing over time.

import type { Evidence } from "../core/evidence.ts";
import type { SurfacePreview } from "../core/types.ts";
import { str, strOrNull, type Row, type Sql } from "../shared/sql.ts";
import type { EvidenceStore, Sighting } from "./evidence.ts";
import { hashEvidence } from "./evidence.ts";
import type { Shots } from "./shots.ts";

export type FetchHtml = (url: string, timeoutMs?: number) => Promise<string>;

export const fetchPage: FetchHtml = async (url, timeoutMs = 15000) => {
  const res = await fetch(url, { headers: { "user-agent": "tract-link-preview (+local)" }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.text();
};

// What's between each `<name …>` and the `</name>` after it, and the words without them. Read once from the
// start, so a page made of openings that never close costs no more than any other.
const spans = (html: string, name: string): { from: number; in: number; out: number; to: number }[] => {
  const found: { from: number; in: number; out: number; to: number }[] = [];
  const open = new RegExp(`<${name}(?=[\\s/>])[^<>]*>`, "gi");
  const close = new RegExp(`</${name}\\s{0,20}>`, "gi");
  for (let m = open.exec(html); m; m = open.exec(html)) {
    close.lastIndex = open.lastIndex;
    const end = close.exec(html);
    if (!end) break;
    found.push({ from: m.index, in: open.lastIndex, out: end.index, to: close.lastIndex });
    open.lastIndex = close.lastIndex;
  }
  return found;
};
export const between = (html: string, name: string): string[] => spans(html, name).map((s) => html.slice(s.in, s.out));
export const swapped = (html: string, name: string, to: (inner: string) => string): string => {
  let out = "";
  let at = 0;
  for (const s of spans(html, name)) {
    out += html.slice(at, s.from) + to(html.slice(s.in, s.out));
    at = s.to;
  }
  return out + html.slice(at);
};
export const without = (html: string, names: string[]): string => names.reduce((h, n) => swapped(h, n, () => " "), html);
const uncommented = (html: string): string => {
  let out = "";
  let at = 0;
  for (let i = html.indexOf("<!--"); i >= 0; i = html.indexOf("<!--", at)) {
    const end = html.indexOf("-->", i + 4);
    if (end < 0) break;
    out += `${html.slice(at, i)} `;
    at = end + 3;
  }
  return out + html.slice(at);
};
export const TAG = /<[^<>]+>/g;

const meta = (html: string, key: string): string | null => {
  const a = new RegExp(`<meta[^<>]{1,2000}?(?:property|name)=["']${key}["'][^<>]{1,2000}?content=["']([^"']*)["']`, "i").exec(html)?.[1];
  const b = new RegExp(`<meta[^<>]{1,2000}?content=["']([^"']*)["'][^<>]{1,2000}?(?:property|name)=["']${key}["']`, "i").exec(html)?.[1];
  return a ?? b ?? null;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™" };
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
const unescape = (s: string): string => decode(s).replace(/\s+/g, " ").trim();

export const readPreview = (url: string, html: string): Omit<SurfacePreview, "fetchedAt"> => {
  const title = meta(html, "og:title") ?? between(html, "title")[0] ?? "";
  const description = meta(html, "og:description") ?? meta(html, "description") ?? "";
  const img = meta(html, "og:image") ?? meta(html, "twitter:image");
  let image: string | null;
  try {
    image = img ? new URL(decode(img), url).toString() : null;
  } catch {
    image = null;
  }
  return { url, title: unescape(title), description: unescape(description), image };
};

// The words a reader sees, one block per line: no scripts, styles or markup.
const BLOCK = /<\/?(?:p|div|section|article|main|header|footer|nav|aside|li|ul|ol|h[1-6]|br|tr|td|th|table|blockquote|pre|dd|dt|dl|figure|figcaption|form|label|button|summary|details|hr)\b[^<>]*>/gi;
export const pageText = (html: string): string =>
  decode(
    without(uncommented(html), ["script", "style", "noscript", "template", "svg", "iframe", "head"])
      .replace(BLOCK, "\n")
      .replace(TAG, " "),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

// The line a fact on this page shows as what the page says.
export const pageExcerpt = (summary: string, text: string, url: string): string => (summary || text.split("\n")[0] || url).slice(0, 200);

export interface PageCapture {
  url: string;
  // Title, then description, then the readable text: what proof on this page is checked against.
  text: string;
  hash: string;
  preview: Omit<SurfacePreview, "fetchedAt">;
}

export const capturePage = (url: string, html: string): PageCapture => {
  const preview = readPreview(url, html);
  const text = [preview.title, preview.description, pageText(html)].filter(Boolean).join("\n");
  return { url, text, hash: hashEvidence(text), preview };
};

// A page read now, not kept (for `cofork check --web`, which never writes).
export const readPageNow = async (url: string, fetchHtml: FetchHtml = fetchPage, timeoutMs = 8000): Promise<PageCapture> => capturePage(url, await fetchHtml(url, timeoutMs));

export interface PageState {
  url: string;
  latest: Sighting | null;
  // When it last answered, and why the last try failed (null when it worked).
  okAt: string | null;
  checkedAt: string | null;
  error: string | null;
}

export interface Previews {
  get(url: string): Promise<SurfacePreview | null>;
  all(): Promise<SurfacePreview[]>;
  // Read the page now and keep a new snapshot if it changed. Throws when the page can't be read.
  refresh(url: string): Promise<SurfacePreview>;
  state(url: string): Promise<PageState>;
  history(url: string, limit?: number): Promise<Sighting[]>;
  // Read the page in the background unless it was read within the cache window. Resolves once
  // that's decided, not when the page is read.
  watch(url: string): Promise<void>;
  // Read these now (each at most once per cache window), waiting up to `ms`.
  settle(urls: string[], ms?: number): Promise<void>;
}

// How long a reading of a page counts as current.
export const PAGE_FRESH_MS = 10 * 60_000;

// `shots`: where a snapshot's picture is taken and kept (in the background, never holding up the read).
export const createPreviews = (db: Sql, evidence: EvidenceStore, fetchHtml: FetchHtml = fetchPage, o: { freshMs?: number; timeoutMs?: number; shots?: Shots } = {}): Previews => {
  const freshMs = o.freshMs ?? PAGE_FRESH_MS;
  const pending = new Map<string, Promise<SurfacePreview>>();

  const legacy = (r: Row): SurfacePreview => ({ url: str(r.url), title: str(r.title), description: str(r.description), image: strOrNull(r.image), fetchedAt: str(r.fetched_at) });
  const toPreview = (url: string, e: Evidence, fetchedAt: string): SurfacePreview => ({
    url,
    title: e.meta.title ?? e.summary,
    description: e.meta.description ?? "",
    image: e.meta.image ?? null,
    fetchedAt,
  });

  const state = async (url: string): Promise<PageState> => {
    const c = await db.one("select * from page_checks where url = ?", url);
    return { url, latest: await evidence.latest(url, { kind: "page" }), okAt: c ? strOrNull(c.ok_at) : null, checkedAt: c ? str(c.checked_at) : null, error: c ? strOrNull(c.error) : null };
  };

  const get = async (url: string): Promise<SurfacePreview | null> => {
    const s = await state(url);
    if (s.latest) return toPreview(url, s.latest.evidence, s.okAt ?? s.latest.seenAt);
    const r = await db.one("select * from surface_previews where url = ?", url);
    return r ? legacy(r) : null;
  };

  const checked = (url: string, error: string | null) =>
    db.run(
      "insert into page_checks (url, checked_at, ok_at, error) values (?, ?, ?, ?) on conflict(url) do update set checked_at = excluded.checked_at, ok_at = coalesce(excluded.ok_at, page_checks.ok_at), error = excluded.error",
      url,
      new Date().toISOString(),
      error ? null : new Date().toISOString(),
      error,
    );

  const refresh = (url: string): Promise<SurfacePreview> => {
    const running = pending.get(url);
    if (running) return running;
    const p = (async () => {
      try {
        const page = capturePage(url, await fetchHtml(url, o.timeoutMs ?? 15000));
        const kept = await evidence.capture({
          kind: "page",
          source: url,
          content: page.text,
          summary: page.preview.title || page.preview.description,
          meta: { title: page.preview.title, description: page.preview.description, image: page.preview.image },
          untrusted: true,
        });
        await checked(url, null);
        if (o.shots) o.shots.take(url, kept.evidence.id).catch(() => undefined);
        return (await get(url)) as SurfacePreview;
      } catch (e) {
        await checked(url, e instanceof Error ? (e.name === "TimeoutError" ? "it didn't answer in time" : e.message) : String(e)).catch(() => undefined);
        throw e;
      } finally {
        pending.delete(url);
      }
    })();
    pending.set(url, p);
    return p;
  };

  const due = async (url: string): Promise<boolean> => {
    if (!/^https?:\/\//i.test(url)) return false;
    const r = await db.one("select checked_at from page_checks where url = ?", url);
    const at = r ? str(r.checked_at) : null;
    return !at || Date.now() - Date.parse(at) > freshMs;
  };

  return {
    get,
    all: async () => {
      const urls = new Set([...(await evidence.sources({ kind: "page" })), ...(await db.all("select url from surface_previews order by url")).map((r) => str(r.url))]);
      const out: SurfacePreview[] = [];
      for (const u of urls) {
        const p = await get(u);
        if (p) out.push(p);
      }
      return out;
    },
    refresh,
    state,
    history: (url, limit = 50) => evidence.history(url, { kind: "page", limit }),
    async watch(url) {
      if (!pending.has(url) && (await due(url)) && !pending.has(url)) refresh(url).catch(() => undefined);
    },
    async settle(urls, ms = 9000) {
      const unique = [...new Set(urls)];
      const dueNow = await Promise.all(unique.map(due));
      const todo = unique.filter((_, i) => dueNow[i]).map((u) => refresh(u).catch(() => undefined));
      if (!todo.length) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([Promise.all(todo), new Promise((r) => (timer = setTimeout(r, ms)))]);
      clearTimeout(timer);
    },
  };
};
