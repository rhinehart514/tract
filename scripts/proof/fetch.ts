// Reading a cited page to check a quote, outside the run. FROZEN with the scoring. The address came from
// an agent, so it's untrusted: only public http(s), never this machine or a private network (the dry run
// may reach its own stand-in site and nothing else).

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const PRIVATE = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|::$|fc|fd|fe80|::ffff:)/i;
export const allowed = async (url: string, standIn: string | null): Promise<boolean> => {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (standIn) return u.origin === standIn;
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.port) return false;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!isIP(host) && !host.includes(".")) return false;
  const all = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  return all.length > 0 && all.every((a) => !PRIVATE.test(a.address));
};

export const textOf = (html: string): string =>
  html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;|&#x27;|&rsquo;|&#8217;/g, "'").replace(/&quot;|&#34;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

// The page's text, or null when it can't be read. Redirects are followed by hand so each is checked.
export const page = async (url: string, standIn: string | null): Promise<string | null> => {
  let at = url;
  try {
    for (let i = 0; i < 6; i++) {
      if (!(await allowed(at, standIn))) return null;
      const r = await fetch(at, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0 (compatible; quote-check)", accept: "text/html,text/plain,application/json" } });
      const to = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && to) {
        at = new URL(to, at).href;
        continue;
      }
      return r.ok ? textOf((await r.text()).slice(0, 3_000_000)) : null;
    }
  } catch {
    return null;
  }
  return null;
};
