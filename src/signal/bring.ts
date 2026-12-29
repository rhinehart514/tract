// Reads a link somebody wants to work with into its parts: a thread's replies, a community's posts, a
// repo's requests, a sheet's rows, a page's sections. Only the public web, signed in as nobody.

import { fromJson, sections, table, takeApart, thread, cellsOf, type Brought, type Reply } from "../core/brought.ts";
import { between, pageText, readPreview, swapped, TAG, without } from "./previews.ts";
import { readPublic } from "./quotes.ts";
import { readThread, recentPosts, REDDIT_SETUP, redditAppFromEnv, subOf, type Found, type RedditComment, type RedditPost } from "./reddit.ts";
import { plain } from "./sources.ts";

export interface Readers {
  page(url: string): Promise<string>;
  thread(url: string): Promise<Found<{ post: RedditPost; comments: RedditComment[] } | null>>;
  posts(sub: string): Promise<RedditPost[] | null>;
}
const DAY = 86_400_000;
export const publicReaders: Readers = {
  page: readPublic,
  thread: (url) => readThread(globalThis.fetch, { url, days: 365, most: 300 }, { app: redditAppFromEnv() }),
  posts: (sub) => recentPosts(globalThis.fetch, sub, new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10), { app: redditAppFromEnv(), pages: 3, until: Date.now() + 25_000 }),
};

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const word = (v: unknown): string => (typeof v === "string" ? v : "");
const size = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const json = async (r: Readers, url: string): Promise<unknown> => JSON.parse(await r.page(url)) as unknown;

// A page as its headings and what's under each, and its table when that's what the page is.
const MOST_PAGE = 2_000_000;
export const pageParts = (given: string, name: string): Brought => {
  const html = given.slice(0, MOST_PAGE);
  // The longest of them: a shop's page can have an article for every other thing it sells.
  const longest = (tag: string) => between(html, tag).sort((a, b) => b.length - a.length)[0];
  const body = longest("main") ?? longest("article") ?? without(html, ["nav", "footer"]);
  const text = pageText(body);
  const big = between(body, "table").sort((a, b) => b.length - a.length)[0];
  if (big !== undefined && pageText(big).length > text.length / 2) {
    const rows = between(big, "tr").map((r) => [...r.matchAll(/<t[dh]\b[^<>]*>/gi)].map((m, i, all) => pageText(r.slice(m.index, all[i + 1]?.index ?? r.length)).replace(/\n/g, " "))).filter((r) => r.length);
    if (rows.length > 5) return table(rows, name);
  }
  // The headings are kept as marks; everything else is the words under them.
  const marked = pageText(["h1", "h2", "h3", "h4"].reduce((h, tag) => swapped(h, tag, (x) => `<p>## ${x.replace(TAG, " ").replace(/\s+/g, " ").trim()}</p>`), body));
  const parts = sections(marked.replace(/^#+\s*$/gm, ""), name, "page");
  return given.length > MOST_PAGE ? { ...parts, part: true } : parts;
};

const hackerNews = (item: Record<string, unknown>, out: Reply[] = [], depth = 0): Reply[] => {
  for (const k of list(item.children).map(rec)) {
    if (word(k.text)) out.push({ by: word(k.author), text: plain(word(k.text)), day: word(k.created_at).slice(0, 10), depth, url: `https://news.ycombinator.com/item?id=${size(k.id)}` });
    if (depth < 6) hackerNews(k, out, depth + 1);
  }
  return out;
};

const TOO_LITTLE = 80;
export const readLink = async (link: string, r: Readers = publicReaders): Promise<Brought> => {
  const u = new URL(link);
  const host = u.hostname.replace(/^www\./, "");
  const path = u.pathname.replace(/\/+$/, "");
  if (host === "reddit.com" || host.endsWith(".reddit.com")) {
    if (/\/comments\//.test(path)) {
      const got = await r.thread(link);
      if (!got.items) throw new Error(`Reddit wouldn't show that thread, and neither archive has it. Paste the words instead. ${REDDIT_SETUP}`);
      const { post, comments } = got.items;
      const own = { by: post.author, text: [post.title, post.text].filter(Boolean).join("\n\n"), day: post.day, score: post.score, url: post.url };
      const whole = thread(post.title, [own, ...comments.map((c) => ({ by: c.author, text: c.text, score: c.score, depth: c.depth, url: post.url, ...(c.day ? { day: c.day } : {}) }))]);
      // Some are always deleted, so only a real gap says there's more.
      return comments.length < post.comments * 0.8 ? { ...whole, part: true } : whole;
    }
    const sub = /^\/r\/([^/]+)$/.exec(path)?.[1];
    if (!sub) throw new Error("Open one thread or one community (reddit.com/r/…).");
    const posts = await r.posts(subOf(sub));
    if (!posts?.length) throw new Error(`Reddit doesn't show r/${sub} to programs that aren't signed in, and the public archive isn't answering just now. ${REDDIT_SETUP}`);
    return thread(`r/${sub}`, posts.map((p) => ({ by: p.author, text: [p.title, p.text].filter(Boolean).join("\n\n"), day: p.day, score: p.score, comments: p.comments, url: p.url })));
  }
  if (host === "news.ycombinator.com" && u.searchParams.get("id")) {
    const item = rec(await json(r, `https://hn.algolia.com/api/v1/items/${encodeURIComponent(u.searchParams.get("id") ?? "")}`));
    const title = word(item.title) || "Hacker News thread";
    return thread(title, [{ by: word(item.author), text: [title, plain(word(item.text))].filter(Boolean).join("\n\n"), day: word(item.created_at).slice(0, 10), url: link }, ...hackerNews(item)]);
  }
  // What people ask a repo for, the most wanted first.
  const repo = host === "github.com" ? /^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(\/issues)?$/.exec(path) : null;
  if (repo) {
    const name = `${repo[1] ?? ""}/${repo[2] ?? ""}`;
    // A hundred is the most GitHub gives at once, and the most wanted come first.
    const all = list(await json(r, `https://api.github.com/repos/${name}/issues?state=open&sort=reactions-%2B1&direction=desc&per_page=100`)).map(rec);
    const issues = all.filter((i) => !i.pull_request);
    if (issues.length)
      return {
        shape: "issues",
        name,
        fields: [{ id: "votes", label: "Votes" }, { id: "comments", label: "Comments" }, { id: "labels", label: "Labels" }],
        items: issues.map((i, k) => {
          const labels = list(i.labels).map((l) => word(rec(l).name)).filter(Boolean).join(", ");
          return { n: k + 1, name: word(i.title).slice(0, 200), text: `${word(i.title)}\n\n${word(i.body)}`.slice(0, 4000), day: word(i.created_at).slice(0, 10), url: word(i.html_url), by: word(rec(i.user).login), values: { votes: size(rec(i.reactions)["+1"]), comments: size(i.comments), ...(labels ? { labels } : {}) } };
        }),
        of: issues.length,
        ...(all.length >= 100 ? { part: true as const } : {}),
      };
    return sections(await r.page(`https://raw.githubusercontent.com/${name}/HEAD/README.md`), name, "page");
  }
  const sheet = host === "docs.google.com" ? /^\/spreadsheets\/d\/([\w-]+)/.exec(path)?.[1] : undefined;
  if (sheet) {
    const gid = /gid=(\d+)/.exec(link)?.[1];
    const csv = await r.page(`https://docs.google.com/spreadsheets/d/${sheet}/export?format=csv${gid ? `&gid=${gid}` : ""}`);
    if (/^\s*<(!doctype|html)/i.test(csv)) throw new Error("That sheet isn't shared with anyone who has the link. Share it that way, or download it and drop the file here.");
    return table(cellsOf(csv, ","), "Google sheet");
  }
  const text = await r.page(link);
  const called = decodeURIComponent(path.split("/").pop() ?? "") || host;
  if (!/<(!doctype|html|body|head|div|p)\b/i.test(text.slice(0, 4000))) return fromJson(text, called) ?? takeApart(text, called);
  const got = pageParts(text, readPreview(link, text).title.slice(0, 80) || host);
  if (got.items.reduce((n, i) => n + i.text.length, 0) < TOO_LITTLE) throw new Error("That page only draws itself in a browser, so there was nothing to read. Copy what you need from it and paste it here.");
  return got;
};
