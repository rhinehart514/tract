#!/usr/bin/env node
/* global process, console */
// The one way to look something up in the hundred investigations: the same pages and the same order for
// every way. SOURCES is the file they're in, SOURCES_LOG where this way's searches go.
import { appendFileSync, readFileSync } from "node:fs";

const [verb, ...rest] = process.argv.slice(2);
const all = JSON.parse(readFileSync(process.env.SOURCES, "utf8"));
const wordsOf = (s) => s.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => !/^(?:the|a|an|to|of|at|for|in|what|how|who|it|they|and|do|does|is)$/.test(w)).map((w) => w.replace(/(?:ing|es|s)$/, "")) ?? [];
if (!verb || verb === "help") console.log('sources search "a few words"   up to 10 pages, best first: number, day, who says so, title\nsources read <number>          the whole page\nA search looks at titles and pages. What a page found is only in the page.');
else if (verb === "search") {
  const q = [...new Set(wordsOf(rest.join(" ")))];
  const docs = all.map((d) => ({ d, title: new Set(wordsOf(d.title)), text: new Set(wordsOf(d.text)) }));
  const rare = new Map(q.map((w) => [w, Math.log(1 + all.length / (1 + docs.filter((x) => x.title.has(w) || x.text.has(w)).length))]));
  const best = docs.map((x) => ({ d: x.d, n: q.reduce((n, w) => n + (x.title.has(w) ? 3 : x.text.has(w) ? 1 : 0) * rare.get(w), 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.d.id.localeCompare(b.d.id)).slice(0, 10);
  appendFileSync(process.env.SOURCES_LOG, `${JSON.stringify(rest.join(" "))}\n`);
  console.log(best.length ? best.map(({ d }) => `${d.id} | ${d.day} | ${d.kind === "seller" ? "a seller's claim" : "measured"} | ${d.title}`).join("\n") : "Nothing with those words. Try others.");
} else if (verb === "read") {
  for (const id of rest) { const d = all.find((x) => x.id === id.replace(/\D/g, "")); console.log(d ? `Source ${d.id}. ${d.title}\n${d.text}\n` : `There's no source ${id}.`); }
} else { console.log("Run sources help."); process.exit(1); }
