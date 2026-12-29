#!/usr/bin/env node
/* global process, console, fetch */
// The one way to search in the three-way test: Hacker News comments, the same answer for the same words
// whoever asks. POSTS_KEPT is where answers are kept, POSTS_LOG where this business's searches are.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const [first, ...rest] = process.argv.slice(2);
const kept = process.env.POSTS_KEPT;
const strip = (s) => (s ?? "").replace(/<p>/g, "\n").replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&#x2F;/g, "/").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
if (!first || first === "help") {
  console.log('posts "a few words"   up to 8 Hacker News comments with those words, best first\nposts --page 1 "..."  the next 8\nEach has its id, who wrote it, and what they said. Two to four plain words find most.');
  process.exit(0);
}
const page = first === "--page" ? Math.min(5, Math.max(0, Number(rest[0]) || 0)) : 0;
const words = (first === "--page" ? rest.slice(1) : [first, ...rest]).join(" ").slice(0, 200);
mkdirSync(kept, { recursive: true });
const key = join(kept, `${createHash("sha256").update(`${words.toLowerCase()}|${page}`).digest("hex").slice(0, 24)}.json`);
let hits;
if (existsSync(key)) hits = JSON.parse(readFileSync(key, "utf8"));
else {
  const r = await fetch(`https://hn.algolia.com/api/v1/search?tags=comment&hitsPerPage=8&page=${page}&query=${encodeURIComponent(words)}`);
  if (!r.ok) { console.log(`The search didn't answer (${r.status}). Try again.`); process.exit(1); }
  hits = (await r.json()).hits.map((h) => ({ id: h.objectID, author: h.author, day: h.created_at.slice(0, 10), text: strip(h.comment_text) }));
  // Whole or not there: others may be reading.
  const part = `${key}.part`;
  writeFileSync(`${part}${process.pid}`, JSON.stringify(hits));
  renameSync(`${part}${process.pid}`, key);
}
appendFileSync(process.env.POSTS_LOG, `${JSON.stringify(`${words}${page ? ` page ${page}` : ""}`)}\n`);
console.log(hits.length ? hits.map((h) => `id ${h.id} by ${h.author}, ${h.day}\n${h.text.length > 700 ? `${h.text.slice(0, 700)}…` : h.text}`).join("\n\n---\n\n") : "Nothing with those words. Try fewer, or others.");
