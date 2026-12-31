// Whether words somebody quoted are really on the page they gave. Tract opens the link itself and looks,
// so an agent can't back an idea with something nobody wrote. Only what came of it is kept, never the page.
//
// The links come from agents, so this reads only the public web: never this computer, never the network
// it's on, however the name resolves and wherever the page sends it next.

import { createHash } from "node:crypto";
import { lookup as resolveName } from "node:dns";
import { request as httpGet, type IncomingMessage } from "node:http";
import { request as httpsGet } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { siteOf, wordsIn, type Quoted } from "../core/ideas.ts";
import { num, str, type Sql } from "../shared/sql.ts";
import { pageText } from "./previews.ts";
import { ghCli, githubWhole, readPost } from "./sources.ts";

const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 128], ["::1", 128], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) PRIVATE.addSubnet(net, bits, "ipv6");
export const isPublic = (address: string): boolean => {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (v4) return isPublic(v4);
  // An IPv4 address written inside an IPv6 one in hex.
  if (/^::ffff:/i.test(address)) return false;
  const is = isIP(address);
  return is === 4 ? !PRIVATE.check(address, "ipv4") : is === 6 && !PRIVATE.check(address, "ipv6");
};

const TIME = 12_000;
const MOST = 4_000_000;
const HOPS = 5;
const PRIVATE_WORDS = "it isn't on the public web";
// The address that was checked is the one connected to: the name isn't looked up a second time.
export const publicOnly: LookupFunction = (host, o, done) =>
  resolveName(host, { ...o, all: true }, (e, found) => {
    if (e) return done(e, "", 0);
    const first = found.find((a) => isPublic(a.address));
    if (!first || found.some((a) => !isPublic(a.address))) return done(Object.assign(new Error(PRIVATE_WORDS), { code: "EPRIVATE" }), "", 0);
    if (o.all) return done(null, found);
    done(null, first.address, first.family);
  });
const unzip = (body: Buffer, how: string): Buffer => (how === "gzip" ? gunzipSync(body, { maxOutputLength: MOST * 4 }) : how === "br" ? brotliDecompressSync(body, { maxOutputLength: MOST * 4 }) : how === "deflate" ? inflateSync(body, { maxOutputLength: MOST * 4 }) : body);

// One page of the public web as it was served. Throws with a reason in plain words.
export const readPublic = async (url: string): Promise<string> => {
  const signal = AbortSignal.timeout(TIME);
  let at = new URL(url);
  for (let hop = 0; hop <= HOPS; hop++) {
    if (at.protocol !== "https:" && at.protocol !== "http:") throw new Error("it isn't a web page");
    const host = at.hostname.replace(/^\[|\]$/g, "");
    if ((isIP(host) && !isPublic(host)) || /(^|\.)localhost$/i.test(host)) throw new Error(PRIVATE_WORDS);
    const res = await new Promise<IncomingMessage>((ok, no) => {
      const get = at.protocol === "https:" ? httpsGet : httpGet;
      get(at, { signal, lookup: publicOnly, headers: { "user-agent": "tract-link-preview (+local)", accept: "text/html,text/plain,application/json;q=0.8", "accept-encoding": "gzip, br" } }, ok).once("error", no).end();
    });
    const code = res.statusCode ?? 0;
    if (code >= 300 && code < 400 && res.headers.location) {
      res.destroy();
      at = new URL(res.headers.location, at);
      continue;
    }
    if (code !== 200) {
      res.destroy();
      throw new Error(code === 404 || code === 410 ? "the page isn't there" : code === 401 || code === 403 || code === 429 ? "the site doesn't let Tract read it" : `the site answered ${code}`);
    }
    if (!/^(text\/|application\/(xhtml|json|ld\+json|xml))/i.test(res.headers["content-type"] ?? "text/html")) {
      res.destroy();
      throw new Error("it's a file, not a page");
    }
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of res) {
      size += (part as Buffer).length;
      if (size > MOST) {
        res.destroy();
        throw new Error("the page is too big");
      }
      parts.push(part as Buffer);
    }
    return unzip(Buffer.concat(parts), res.headers["content-encoding"] ?? "").toString("utf8");
  }
  throw new Error("the page keeps sending you on");
};

export interface Pages {
  page(url: string): Promise<string>;
  // A post on a site with its own reader, as plain words.
  post(url: string): Promise<string>;
}
// The post an address is for, written the one way its reader takes it, or null when it's any other page.
// Read from the site itself: another site's address can carry a post's address inside it.
export const postAt = (url: string): string | null => {
  const u = URL.canParse(url) ? new URL(url) : null;
  if (!u) return null;
  const host = u.hostname.replace(/^www\./, "");
  const path = u.pathname;
  if (host === "news.ycombinator.com") {
    const id = u.searchParams.get("id") ?? "";
    return path === "/item" && /^\d+$/.test(id) ? `https://${host}/item?id=${id}` : null;
  }
  const post =
    host === "reddit.com" || host.endsWith(".reddit.com") ||
    (host === "bsky.app" && /^\/profile\/[^/]+\/post\/[^/]+/.test(path)) ||
    (host === "github.com" && /^\/[^/]+\/[^/]+\/(issues|discussions)\/\d+/.test(path));
  return post ? `https://${host}${path}` : null;
};
const NOT_READ = /couldn't be read|^GitHub threads need/;
export const thePublicWeb: Pages = { page: readPublic, post: async (url) => (await githubWhole(url, { fetch: globalThis.fetch, gh: ghCli })) ?? readPost(url, { fetch: globalThis.fetch, gh: ghCli }) };

// What's written on a page that draws itself later is still in what was served, between other things.
const served = (html: string): string => html.replace(/\\u([0-9a-f]{4})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\[nrt]/g, " ").replace(/<[^>]+>/g, " ");
const EMPTY = 200;
// Why a page didn't open, in plain words.
export const why = (e: unknown): string => whyOf(e);
const whyOf = (e: unknown): string => {
  const { name = "", message = "", code = "" } = e as { name?: string; message?: string; code?: string };
  if (name === "TimeoutError" || name === "AbortError") return "it didn't answer in time";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "there's no site at that address";
  return /^(it|the) /.test(message) ? message : "it couldn't be opened";
};
export const lookFor = async (web: Pages, url: string, words: string): Promise<{ state: Quoted; why: string }> => {
  try {
    const post = postAt(url);
    if (post) {
      const text = await web.post(post).catch(() => "couldn't be read");
      if (wordsIn(text, words)) return { state: "found", why: "" };
      // Its own reader leaves out long threads' ends, and some need an account: the page itself may have it.
      const html = await web.page(url).catch(() => "");
      if (wordsIn(pageText(html), words) || wordsIn(served(html), words)) return { state: "found", why: "" };
      if (!NOT_READ.test(text)) return { state: "missing", why: "" };
      return { state: "unread", why: `${siteOf(url)} couldn't be read` };
    }
    const html = await web.page(url);
    const text = pageText(html);
    if (wordsIn(text, words) || wordsIn(served(html), words)) return { state: "found", why: "" };
    // Text with no page around it is all there is of it, however short.
    return text.length < EMPTY && /<[a-z!/][^>]*>/i.test(html) ? { state: "unread", why: "the page only shows in a browser" } : { state: "missing", why: "" };
  } catch (e) {
    return { state: "unread", why: whyOf(e) };
  }
};

export interface QuoteCheck {
  state: Quoted;
  why: string;
  // How often it was tried, and when last.
  tries: number;
  at: string;
}
export const quoteId = (url: string, words: string): string => createHash("sha256").update(`${url}\n${words}`).digest("hex");

export const createQuotes = (db: Sql, web: Pages = thePublicWeb) => ({
  async of(ids: string[]): Promise<Map<string, QuoteCheck>> {
    if (!ids.length) return new Map();
    return new Map((await db.all("select * from signal_quotes where id in (select json_array_elements_text(?::json))", JSON.stringify(ids))).map((r) => [str(r.id), { state: str(r.state) as Quoted, why: str(r.why), tries: num(r.tries), at: str(r.at) }]));
  },
  async check(url: string, words: string): Promise<QuoteCheck> {
    const { state, why } = await lookFor(web, url, words);
    const r = await db.one(
      "insert into signal_quotes (id, url, state, why, at) values (?, ?, ?, ?, ?) on conflict (id) do update set state = excluded.state, why = excluded.why, at = excluded.at, tries = signal_quotes.tries + 1 returning tries",
      quoteId(url, words), url, state, why, new Date().toISOString(),
    );
    return { state, why, tries: num(r?.tries), at: new Date().toISOString() };
  },
});
export type Quotes = ReturnType<typeof createQuotes>;
