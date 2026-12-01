// Hacker News through the free Algolia API: stories and comments from the last 30 days.

import { z } from "zod";
import { ageLabel, getJson, type Source } from "./types.ts";

const Hit = z.object({
  objectID: z.string(),
  author: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  story_title: z.string().nullable().optional(),
  comment_text: z.string().nullable().optional(),
  created_at_i: z.number(),
});
const Response = z.object({ hits: z.array(Hit) });

const stripHtml = (h: string): string =>
  h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&#x2F;/g, "/").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();

// Job threads are people selling labor, not buyers.
const JOB_THREAD = /who is hiring|who wants to be hired|seeking freelancer/i;

export const hn: Source = {
  type: "hn",
  label: "Hacker News",
  produces: "community",
  fetch: async (query, ctx) => {
    const since = Math.floor(Date.now() / 1000) - 30 * 24 * 3600;
    const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=(story,comment)&numericFilters=created_at_i>${since}&hitsPerPage=20`;
    const data = Response.parse(await getJson(url));
    return data.hits
      .filter((h) => !JOB_THREAD.test(h.story_title ?? "") && h.story_title !== "[dead]")
      .map((h) => {
        const text = stripHtml(h.comment_text ?? h.title ?? "");
        const hours = Math.max(0, Date.now() / 3_600_000 - h.created_at_i / 3600);
        const author = h.author ?? "unknown";
        return {
          product: ctx.product,
          kind: "community" as const,
          title: h.title ? h.title : `${author} on "${h.story_title ?? "a thread"}"`,
          evidence: text.slice(0, 600),
          whyNow: `Posted on Hacker News ${ageLabel(hours)} ago, matching "${query}".`,
          sourceName: "Hacker News",
          sourceUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
          play: ctx.play,
          strength: ctx.rate(`${h.story_title ?? ""} ${h.title ?? ""} ${text}`),
          observedAt: new Date(h.created_at_i * 1000).toISOString().replace("T", " ").slice(0, 19),
          entity: { kind: "person" as const, name: author, url: `https://news.ycombinator.com/user?id=${author}` },
        };
      });
  },
};
