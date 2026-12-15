// Anchors tie a claim to where it is true in the product's own repo, and turn
// that place into a fingerprint so a code change is noticed.
//
//   src/lib/plans.ts                 the whole file
//   src/lib/plans.ts:12  or  :12-14  those lines
//   src/lib/plans.ts#PRO_PRICE       the first line containing that phrase (survives lines moving)
//   https://…                        a page outside the repo: checked against the text of its latest
//                                    snapshot, so the fact goes stale when the page changes

import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { Anchor } from "../core/types.ts";

export const parseAnchor = (raw: string | null): Anchor | null => {
  if (!raw) return null;
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) return { kind: "url", raw: s, url: s };
  const hash = s.indexOf("#");
  if (hash > 0) return { kind: "phrase", raw: s, path: s.slice(0, hash).trim(), phrase: s.slice(hash + 1).trim() };
  const lines = /^(.+?):(\d+)(?:-(\d+))?$/.exec(s);
  if (lines) return { kind: "lines", raw: s, path: lines[1] ?? "", from: Number(lines[2]), to: Number(lines[3] ?? lines[2]) };
  return { kind: "file", raw: s, path: s };
};

// `unchecked`: nobody could look (a page that didn't answer, or a check that skips pages). That
// isn't the proof being gone, so a fact keeps its last status instead of turning "removed".
export type Read = { found: true; fingerprint: string; excerpt: string; unchecked?: string } | { found: false; why: string; unchecked?: true };

// What a page says now, as far as Tract knows: its latest snapshot (`note` when the last try to
// read it failed), or why it hasn't been read.
export type WebRead = { found: true; fingerprint: string; excerpt: string; note?: string } | { found: false; why: string };
export type WebProof = (url: string) => WebRead;

const sha = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 16);

// What url proof was locked to before pages were read: the address itself. A lock like this has
// no page to compare against yet; the first snapshot becomes its baseline.
export const addressFingerprint = (url: string): string => sha(url);

// Before a commit (`tract check --staged`), facts are checked against what is being committed,
// not against the files on disk, which may hold edits that aren't part of the commit.
const textAt = (repo: string, rel: string, full: string): string | null => {
  if (process.env.TRACT_STAGED === "1") {
    const r = spawnSync("git", ["-C", repo, "show", `:${rel.split(sep).join("/")}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    // Not in the commit (deleted or never added): the proof is gone for this commit.
    return r.status === 0 ? r.stdout : null;
  }
  return existsSync(full) && statSync(full).isFile() ? readFileSync(full, "utf8") : null;
};

// What a passage says as a person reads it: a line of markup (`<div><strong>Kit</strong><p>Base…`)
// becomes its text ("Kit. Base…"), entities decoded and whitespace collapsed; anything else is only
// trimmed. Only HTML tag names count as markup, so `useState<string>()` or `a < b` stays as it is.
const BLOCK = "address|article|aside|blockquote|br|dd|details|div|dl|dt|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|td|th|tr|ul";
const INLINE = "a|abbr|b|button|code|em|i|img|input|label|mark|small|span|strong|sub|sup|svg|time|u";
const BLOCK_TAG = new RegExp(`<\\/?(?:${BLOCK})\\b[^<>]*>`, "gi");
const INLINE_TAG = new RegExp(`<\\/?(?:${INLINE})\\b[^<>]*>`, "gi");
const ANY_TAG = new RegExp(`<\\/?(?:${BLOCK}|${INLINE})\\b[^<>]*>`, "i");
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
export const readable = (text: string): string => {
  if (!ANY_TAG.test(text)) return text.trim();
  return text
    .replace(INLINE_TAG, "")
    .split(BLOCK_TAG)
    .map((piece) =>
      piece
        .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) =>
          e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? all),
        )
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .reduce((out, piece) => (!out ? piece : /[.!?:;…]$/.test(out) ? `${out} ${piece}` : `${out}. ${piece}`), "");
};
const excerptOf = (text: string): string => readable(text).slice(0, 200);

// Read what an anchor points at, inside the repo only. A page is read through `web` (its snapshots);
// without it, or before its first snapshot, url proof is unchecked.
export const readAnchor = (repo: string, a: Anchor, web?: WebProof): Read => {
  if (a.kind === "url") {
    if (!web) return { found: false, why: "pages aren't read here", unchecked: true };
    const w = web(a.url);
    if (!w.found) return { found: false, why: w.why, unchecked: true };
    return { found: true, fingerprint: w.fingerprint, excerpt: w.excerpt, ...(w.note ? { unchecked: w.note } : {}) };
  }
  const full = resolve(repo, a.path);
  const rel = relative(repo, full);
  if (rel.startsWith("..") || isAbsolute(rel)) return { found: false, why: "outside the repo" };
  const text = textAt(repo, rel, full);
  if (text === null) return { found: false, why: "file not found" };
  const lines = text.split("\n");
  if (a.kind === "file")
    return {
      found: true,
      fingerprint: sha(text),
      excerpt: excerptOf(lines.find((l) => l.trim()) ?? ""),
    };
  if (a.kind === "lines") {
    if (a.from < 1 || a.to > lines.length || a.from > a.to) return { found: false, why: "lines not found" };
    const part = lines.slice(a.from - 1, a.to).join("\n");
    return { found: true, fingerprint: sha(part), excerpt: excerptOf(part) };
  }
  const line = lines.find((l) => l.includes(a.phrase));
  if (!line) return { found: false, why: "phrase not found" };
  return { found: true, fingerprint: sha(line.trim()), excerpt: excerptOf(line) };
};

// The line a phrase proof sits on now (1-based), so a page can link to exactly what's watched.
export const phraseLine = (repo: string, a: Anchor): number | undefined => {
  if (a.kind !== "phrase") return undefined;
  const full = resolve(repo, a.path);
  const rel = relative(repo, full);
  if (rel.startsWith("..") || isAbsolute(rel)) return undefined;
  const text = textAt(repo, rel, full);
  const at = text?.split("\n").findIndex((l) => l.includes(a.phrase)) ?? -1;
  return at >= 0 ? at + 1 : undefined;
};

// Where git says a proof's file went: a rename being committed, or one in recent history (a chain
// of them followed to the end). Only when the proof's words are still there, so a fact whose file
// moved without its code changing can be pointed at the new path instead of looking gone.
export const movedTo = (repo: string, a: Anchor): string | null => {
  if (a.kind === "url") return null;
  const renames = (args: string[]): [string, string][] => {
    const r = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    if (r.status !== 0) return [];
    return r.stdout.split("\n").flatMap((l) => {
      const [kind, from, to] = l.split("\t");
      return kind?.startsWith("R") && from && to ? [[from, to] as [string, string]] : [];
    });
  };
  // Newest first: what's being committed, then the history.
  const all = [...renames(["diff", "--cached", "-M", "--name-status", "--diff-filter=R"]), ...renames(["log", "-M", "--diff-filter=R", "--name-status", "--format=", "-n", "500"])];
  let path = relative(repo, resolve(repo, a.path)).split(sep).join("/");
  const seen = new Set([path]);
  for (;;) {
    const next = all.find(([from]) => from === path)?.[1];
    if (!next || seen.has(next)) break;
    seen.add(next);
    path = next;
  }
  if (seen.size === 1) return null;
  return readAnchor(repo, { ...a, path }).found ? path : null;
};

// The lines a proof points at, with a line on each side, numbered: what a person reads before
// accepting code as proof, so a TODO comment that happens to hold the phrase can't pass for it.
// Null for a page, a file outside the repo, or a phrase that isn't there.
export const proofLines = (repo: string, a: Anchor, around = 1): { path: string; from: number; lines: string[]; at: number[] } | null => {
  if (a.kind === "url") return null;
  const full = resolve(repo, a.path);
  const rel = relative(repo, full);
  if (rel.startsWith("..") || isAbsolute(rel)) return null;
  const text = textAt(repo, rel, full);
  if (text === null) return null;
  const all = text.split("\n");
  const hit =
    a.kind === "phrase"
      ? [all.findIndex((l) => l.includes(a.phrase))]
      : a.kind === "lines"
        ? Array.from({ length: Math.max(0, Math.min(a.to, all.length) - a.from + 1) }, (_, i) => a.from - 1 + i).slice(0, 8)
        : [all.findIndex((l) => l.trim())];
  const top = hit[0] ?? -1;
  if (top < 0) return null;
  const first = Math.max(0, top - around);
  const last = Math.min(all.length - 1, (hit.at(-1) ?? top) + around);
  return { path: rel.split(sep).join("/"), from: first + 1, lines: all.slice(first, last + 1).map((l) => l.slice(0, 200)), at: hit.map((i) => i + 1) };
};
