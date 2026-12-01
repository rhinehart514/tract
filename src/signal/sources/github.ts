// GitHub repository search (30 requests a minute signed in). Uses GITHUB_TOKEN or the gh CLI's login.

import { execFileSync } from "node:child_process";
import { z } from "zod";
import { ageLabel, getJson, type Source } from "./types.ts";

const Repo = z.object({
  full_name: z.string(),
  html_url: z.string(),
  description: z.string().nullable(),
  stargazers_count: z.number(),
  pushed_at: z.string(),
  owner: z.object({ login: z.string(), html_url: z.string(), type: z.string().optional() }),
});
const Response = z.object({ items: z.array(Repo) });

const token = (): string | null => {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    // No gh login: search still works, at GitHub's lower anonymous limit.
    return null;
  }
};

export const github: Source = {
  type: "github",
  label: "GitHub",
  produces: "person",
  fetch: async (query, ctx) => {
    const t = token();
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=updated&order=desc&per_page=15`;
    const data = Response.parse(await getJson(url, t ? { authorization: `Bearer ${t}` } : {}));
    return data.items.map((r) => {
      const hours = (Date.now() - Date.parse(r.pushed_at)) / 3_600_000;
      return {
        product: ctx.product,
        kind: "person" as const,
        title: r.full_name,
        evidence: r.description ?? "No description.",
        whyNow: `Pushed ${ageLabel(hours)} ago, ${r.stargazers_count} stars, matching "${query}".`,
        sourceName: "GitHub",
        sourceUrl: r.html_url,
        play: ctx.play,
        strength: ctx.rate(`${r.full_name} ${r.description ?? ""}`),
        observedAt: r.pushed_at.replace("T", " ").slice(0, 19),
        entity: { kind: r.owner.type === "Organization" ? ("company" as const) : ("person" as const), name: r.owner.login, url: r.owner.html_url },
      };
    });
  },
};
