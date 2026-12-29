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

// An address inside this computer or this house: opening one can do something there, so an agent putting
// it here isn't enough. A person says to show it.
// A name may end in a dot and still be the same name.
const hostOf = (u: URL): string => u.hostname.replace(/\.+$/, "").toLowerCase();
export const inside = (url: string): boolean => {
  const h = hostOf(new URL(url)).replace(/^\[|\]$/g, "");
  return !h.includes(".") || /^(127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || /\.(local|localhost|internal|lan|home|arpa)$/.test(h);
};
// Said yes to since the page was opened.
export const shownInside = new Set<string>();

// Only the web, and never Cofork's own page: framed with its own origin, that would be the app inside itself.
export const framable = (url: string, app: { hostname: string; port: string }): string | null => {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const local = (h: string) => h === "localhost" || h === "0.0.0.0" || h === "[::1]" || h.startsWith("127.") || h.endsWith(".localhost");
  return local(hostOf(u)) && local(app.hostname) && u.port === app.port ? null : u.href;
};
