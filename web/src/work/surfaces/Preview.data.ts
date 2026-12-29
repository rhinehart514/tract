// The version before, and which addresses may be framed.

import { useState } from "react";

export type Version = { html: string } | { url: string } | { title: string; body: string };

// Kept while the page is open, so a surface drawn again still has what it showed before.
const seen = new Map<string, { now: string; before: string | null }>();
export function useVersions(at: string, v: Version | null): Version | null {
  const key = v ? JSON.stringify(v) : null;
  const [before, setBefore] = useState<string | null>(() => seen.get(at)?.before ?? null);
  const had = seen.get(at);
  if (key !== null && had?.now !== key) {
    seen.set(at, { now: key, before: had?.now ?? null });
    if (had) setBefore(had.now);
  }
  return before === null ? null : (JSON.parse(before) as Version);
}

// Only the web, and never Tract's own page: framed with its own origin, that would be the app inside itself.
export const framable = (url: string, app: { hostname: string; port: string }): string | null => {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const local = (h: string) => h === "localhost" || h === "0.0.0.0" || h === "[::1]" || h.startsWith("127.") || h.endsWith(".localhost");
  return local(u.hostname) && local(app.hostname) && u.port === app.port ? null : u.href;
};
