// The places in a product's repo that say what the product is, outside its .tract file: the README's
// opening, the package, server and plugin descriptions, and docs/intent.md. Tract is for keeping the
// product and how it's sold saying the same thing, so these are compared with the promise
// (get_openings, tract context). A skill's description says when to use it, not what the product is,
// so skills stay out. Read-only, and only these known places: never the whole repo.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Described } from "../core/think.ts";

const MAX = 400;

const read = (repo: string, rel: string): string | null => {
  try {
    const p = join(repo, rel);
    return existsSync(p) ? readFileSync(p, "utf8") : null;
  } catch {
    return null;
  }
};

const jsonDescription = (repo: string, rel: string): string | null => {
  const raw = read(repo, rel);
  if (!raw) return null;
  try {
    const d = (JSON.parse(raw) as { description?: unknown }).description;
    return typeof d === "string" && d.trim() ? d.trim() : null;
  } catch {
    return null;
  }
};

// The first paragraph of prose in a markdown file: past front matter, headings, badges, images,
// comments and code.
export const firstParagraph = (md: string): string | null => {
  const body = md.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "");
  for (const block of body.split(/\n\s*\n/)) {
    const t = block.trim();
    if (!t || /^(#|!\[|\[!\[|<|\||>|-{3,})/.test(t)) continue;
    return t.replace(/\s+/g, " ").slice(0, MAX);
  }
  return null;
};

export const describedIn = (repo: string | null): Described[] => {
  if (!repo) return [];
  const out: Described[] = [];
  const add = (where: string, says: string | null) => {
    if (says?.trim()) out.push({ where, says: says.trim().slice(0, MAX) });
  };
  const readme = read(repo, "README.md");
  add("README.md", readme && firstParagraph(readme));
  add("package.json", jsonDescription(repo, "package.json"));
  add("server.json", jsonDescription(repo, "server.json"));
  add(".claude-plugin/plugin.json", jsonDescription(repo, ".claude-plugin/plugin.json"));
  const intent = read(repo, "docs/intent.md");
  add("docs/intent.md", intent && firstParagraph(intent));
  return out;
};
