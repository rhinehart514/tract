// A page made here, put where anyone can open it (docs/adr/0046). Pure: which hosts there are, what a
// page needs before it goes, and what's looked for once it has. Running it is src/signal/live.ts.

import { isPaymentLink, tagUrl } from "./ref.ts";

export const HOSTS = {
  // Its limits page, read 2026-12-29: not "a free web-hosting service to run your online business".
  github: { label: "GitHub", home: "https://github.com/", program: "gh", get: "Get it from cli.github.com, then run: gh auth login", says: "Free. The page's code is public too, in a repo of its own on your GitHub account. GitHub doesn't allow a shop or a business's main site there: use it to try something, and move it once it sells." },
  cloudflare: { label: "Cloudflare", home: "https://www.cloudflare.com/", program: "wrangler", get: "Run: npm i -g wrangler, then: wrangler login", says: "It goes on your Cloudflare account, as a project of its own." },
  vercel: { label: "Vercel", home: "https://vercel.com/", program: "vercel", get: "Run: npm i -g vercel, then: vercel login", says: "It goes on your Vercel account, as a project of its own." },
} as const;
export type Host = keyof typeof HOSTS;
export const HOST_IDS = Object.keys(HOSTS) as [Host, ...Host[]];

// A page an agent made can ask Cofork for things while it's open here. Out there nobody answers it.
export const needsTract = (html: string): boolean => /\btract\s*\.\s*(?:ready|look|keep|kept|ask|on)\b/.test(html);

const plain = (s: string): string => s.replace(/&amp;/g, "&");
const HREF = /(<a\b[^<>]*?\shref\s*=\s*)(["'])(.*?)\2/gi;
export const linksIn = (html: string): string[] => [...new Set([...html.matchAll(HREF)].map((m) => plain(m[3] ?? "")).filter((u) => /^https?:\/\//i.test(u)))];

const text = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const markTag = (mark: string): string => `<meta name="tract-page" content="${mark}">`;
export const carries = (html: string, mark: string): boolean => mark !== "" && html.includes(markTag(mark));
// Any version of a page Cofork put up, whichever it is.
export const fromTract = (html: string): boolean => /<meta name="tract-page" content="[0-9a-f]+">/.test(html);
// One link with this page's name on it. A payment link always takes it: that's the person's own shop, and
// one copied from an older page would count its sales for that one. Any other link that has a ref keeps it,
// since it can be somebody else's, like the code an affiliate is paid by (`othersIn` says which).
const named = (url: string, ref: string): string => {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (!isPaymentLink(u)) return tagUrl(url, ref);
  u.searchParams.set("ref", ref);
  u.searchParams.set("client_reference_id", ref);
  return u.toString();
};
// The names other than its own that a page's links carry, so what comes back by them counts there.
export const othersIn = (links: string[], ref: string): string[] => [...new Set(links.map((l) => new URL(l).searchParams.get("ref") ?? "").filter((r) => r && r !== ref))];
// The page as it goes out: its links carry its name, so what comes back counts by it, and it says which
// version it is, so opening it later can tell it's this one.
export const readyPage = (html: string, o: { ref: string; mark: string; title: string }): string => {
  const tagged = html.replace(HREF, (all, start: string, q: string, url: string) => (/^https?:\/\//i.test(url) ? `${start}${q}${named(plain(url), o.ref).replace(/&/g, "&amp;")}${q}` : all));
  const head = `${/<meta[^>]+charset/i.test(tagged) ? "" : '<meta charset="utf-8">'}${markTag(o.mark)}${/<title[\s>]/i.test(tagged) ? "" : `<title>${text(o.title)}</title>`}${/name\s*=\s*["']viewport/i.test(tagged) ? "" : '<meta name="viewport" content="width=device-width, initial-scale=1">'}`;
  const at = /<head(?:\s[^>]*)?>/i.exec(tagged) ?? /<html(?:\s[^>]*)?>/i.exec(tagged) ?? /<!doctype[^>]*>/i.exec(tagged);
  const cut = at ? at.index + at[0].length : 0;
  return `${at ? "" : "<!doctype html>"}${tagged.slice(0, cut)}${head}${tagged.slice(cut)}`;
};
export const GONE = '<!doctype html><html lang="en"><head><meta name="robots" content="noindex"><title>Taken down</title></head><body style="font:16px system-ui;display:grid;place-items:center;min-height:90vh;margin:0"><p>This page has been taken down.</p></body></html>';

// before: the version that was there until now. gone: the address answered that nothing is there. missing:
// it didn't open, and why; `silent` when nothing answered at all, which can be this end's fault.
export type Found = { is: "up"; broken: string[]; tried: number } | { is: "before" } | { is: "gone"; why: string } | { is: "missing"; why: string; silent?: true } | { is: "changed" };
// What opening it found, in a sentence.
export const foundSays = (f: Found, links: number): string =>
  f.is === "missing" || f.is === "gone" ? `It didn't open: ${f.why}`
  : f.is === "before" ? "It still shows the version before. Hosts can take a few minutes; if it stays like this, put it live again."
  : f.is === "changed" ? "Something else is at that address now, not the page you said yes to."
  : f.broken.length ? `It's the page you said yes to, but ${f.broken.length === 1 ? "a link on it doesn't" : `${f.broken.length} links on it don't`} open: ${f.broken.join(", ")}.`
  : `It's the page you said yes to${links ? `, and ${links === 1 ? "its link opens" : f.tried < links ? `the first ${f.tried} of its ${links} links open` : `all ${links} of its links open`}` : ""}.`;
