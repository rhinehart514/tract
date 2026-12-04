// Anchors tie a claim to where it is true in the product's own repo, and turn
// that place into a fingerprint so a code change is noticed.
//
//   src/lib/plans.ts                 the whole file
//   src/lib/plans.ts:12  or  :12-14  those lines
//   src/lib/plans.ts#PRO_PRICE       the first line containing that phrase (survives lines moving)
//   https://…                        a page outside the repo (confirmed once, by a person)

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

export type Read = { found: true; fingerprint: string; excerpt: string } | { found: false; why: string };

const sha = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 16);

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

// Read what an anchor points at, inside the repo only.
export const readAnchor = (repo: string, a: Anchor): Read => {
  if (a.kind === "url") return { found: true, fingerprint: sha(a.url), excerpt: a.url };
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
      excerpt:
        lines
          .find((l) => l.trim())
          ?.trim()
          .slice(0, 200) ?? "",
    };
  if (a.kind === "lines") {
    if (a.from < 1 || a.to > lines.length || a.from > a.to) return { found: false, why: "lines not found" };
    const part = lines.slice(a.from - 1, a.to).join("\n");
    return { found: true, fingerprint: sha(part), excerpt: part.trim().slice(0, 200) };
  }
  const line = lines.find((l) => l.includes(a.phrase));
  if (!line) return { found: false, why: "phrase not found" };
  return { found: true, fingerprint: sha(line.trim()), excerpt: line.trim().slice(0, 200) };
};
