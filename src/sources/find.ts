// The Find engine: each play lists its sources; every run is logged with what it
// was fed, so the Flow view can show where each card came from.
// Only public, ToS-safe sources: HN Algolia, GitHub search, the official MCP Registry.

import { execFileSync } from "node:child_process";
import { z } from "zod";
import type { Gtm, SignalInput } from "../core/service.ts";
import type { Play, PlaySource, Truth } from "../core/types.ts";

const HnHit = z.object({
  objectID: z.string(),
  author: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  story_title: z.string().nullable().optional(),
  comment_text: z.string().nullable().optional(),
  story_id: z.number().nullable().optional(),
  created_at_i: z.number(),
});
const HnResponse = z.object({ hits: z.array(HnHit) });

const GhRepo = z.object({
  full_name: z.string(),
  html_url: z.string(),
  description: z.string().nullable(),
  stargazers_count: z.number(),
  pushed_at: z.string(),
  owner: z.object({ login: z.string(), html_url: z.string() }),
});
const GhResponse = z.object({ items: z.array(GhRepo) });

const RegistryResponse = z.object({
  servers: z.array(z.object({ server: z.object({ name: z.string(), description: z.string().optional() }) })).default([]),
});

const stripHtml = (h: string): string =>
  h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();


const STOP = new Set("that this with from have your they their what when which about into over more than just like will would could should them then also only some most very each other these those were been being here there where while does doing done using used make made want need".split(" "));
const words = (s: string): string[] => (s.toLowerCase().match(/[a-z][a-z0-9+.-]{3,}/g) ?? []).filter((w) => !STOP.has(w));

// Fit is relevance to the buyer, not popularity: words from gtm.md and the play's
// trigger raise it, words from the disqualifiers drop it hard.
export const scoreFit = (text: string, truth: Pick<Truth, "buyer" | "message" | "pillars" | "disqualifiers">, play: Pick<Play, "trigger">): number => {
  const hay = new Set(words(text));
  const want = new Set(words([truth.buyer, truth.message, ...truth.pillars, play.trigger].join(" ")));
  const avoid = new Set(words(truth.disqualifiers.join(" ")));
  let hits = 0;
  for (const w of want) if (hay.has(w)) hits += 1;
  let bad = 0;
  for (const w of avoid) if (hay.has(w) && !want.has(w)) bad += 1;
  return Math.max(5, Math.min(95, 25 + hits * 9 - bad * 20));
};

const hoursAgo = (unix: number): number => Math.max(0, (Date.now() / 1000 - unix) / 3600);

// Fresh signals go cold fast: urgency falls off over two days.
const urgencyFromAge = (hours: number): number => Math.round(Math.max(10, 100 - hours * 2));

const getJson = async (url: string, headers: Record<string, string> = {}): Promise<unknown> => {
  const res = await fetch(url, { headers: { "user-agent": "gtm-cli", ...headers } });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
};

const ghToken = (): string | null => {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
};

export const fetchSource = async (product: string, productName: string, play: string, src: PlaySource, rate: (text: string) => number = () => 50): Promise<SignalInput[]> => {
  if (src.type === "hn") {
    const since = Math.floor(Date.now() / 1000) - 30 * 24 * 3600;
    const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(src.query)}&tags=(story,comment)&numericFilters=created_at_i>${since}&hitsPerPage=20`;
    const data = HnResponse.parse(await getJson(url));
    // Job threads are posts by people selling labor, not buyers: skip them.
    const JOB_THREAD = /who is hiring|who wants to be hired|seeking freelancer/i;
    return data.hits
      .filter((h) => !JOB_THREAD.test(h.story_title ?? "") && h.story_title !== "[dead]")
      .map((h) => {
      const text = stripHtml(h.comment_text ?? h.title ?? "");
      const age = hoursAgo(h.created_at_i);
      const author = h.author ?? "unknown";
      return {
        product,
        kind: "signal",
        title: h.title ? h.title : `${author} on "${h.story_title ?? "a thread"}"`,
        summary: text.slice(0, 400),
        whyNow: `Posted on Hacker News ${age < 24 ? `${Math.round(age)}h` : `${Math.round(age / 24)}d`} ago, matching "${src.query}".`,
        sourceUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
        sourceName: "Hacker News",
        play,
        fit: rate(`${h.story_title ?? ""} ${h.title ?? ""} ${text}`),
        urgency: urgencyFromAge(age),
        person: { name: author, url: `https://news.ycombinator.com/user?id=${author}` },
      } satisfies SignalInput;
    });
  }

  if (src.type === "github") {
    const token = ghToken();
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(src.query)}&sort=updated&order=desc&per_page=15`;
    const data = GhResponse.parse(await getJson(url, token ? { authorization: `Bearer ${token}` } : {}));
    return data.items.map((r) => {
      const age = (Date.now() - Date.parse(r.pushed_at)) / 3_600_000;
      return {
        product,
        kind: "signal",
        title: r.full_name,
        summary: r.description ?? "No description.",
        whyNow: `Pushed ${age < 24 ? `${Math.round(age)}h` : `${Math.round(age / 24)}d`} ago, ${r.stargazers_count} stars, matching "${src.query}".`,
        sourceUrl: r.html_url,
        sourceName: "GitHub",
        play,
        fit: rate(`${r.full_name} ${r.description ?? ""}`),
        urgency: urgencyFromAge(age / 3),
        person: { name: r.owner.login, url: r.owner.html_url },
      } satisfies SignalInput;
    });
  }

  const url = `https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(src.query)}&limit=50`;
  const data = RegistryResponse.parse(await getJson(url));
  const names = data.servers.map((x) => x.server.name);
  const slug = productName.toLowerCase().replace(/\s+/g, "");
  const listed = names.some((nm) => nm.toLowerCase().includes(slug));
  return [
    {
      product,
      kind: "surface",
      title: listed ? `Listed in the MCP Registry for "${src.query}"` : `Not listed in the MCP Registry for "${src.query}"`,
      summary: `${names.length} servers match "${src.query}". ${names.slice(0, 6).join(", ")}${names.length > 6 ? "…" : ""}`,
      whyNow: listed ? "Check the description still matches gtm.md." : "Agent builders search here first, and other directories copy it.",
      sourceUrl: `https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(src.query)}`,
      sourceName: "MCP Registry",
      play,
      fit: listed ? 30 : 85,
      urgency: 50,
    },
  ];
};

export interface FindResult {
  added: number;
  seen: number;
  errors: string[];
}

export const runFind = async (gtm: Gtm, product: string): Promise<FindResult> => {
  const t = gtm.truth(product);
  const result: FindResult = { added: 0, seen: 0, errors: [] };
  for (const play of t.plays) {
    for (const src of play.sources) {
      const label = `${src.type}: ${src.query}`;
      try {
        const signals = await fetchSource(product, t.name, play.id, src, (text) => scoreFit(text, t, play));
        const outputs: string[] = [];
        for (const sig of signals) {
          const { card, created } = gtm.addSignal(sig);
          result.seen += 1;
          if (created) {
            result.added += 1;
            outputs.push(`card:${card.id}`);
          }
        }
        gtm.logRun(product, "find", [`truth:${t.version}`, `play:${play.id}`, `source:${label}`], outputs);
      } catch (e) {
        result.errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  return result;
};
