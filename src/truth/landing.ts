// The repo's own pitch, read for the start check (src/core/started.ts): its README and the files a
// visitor reads as the product (home, landing, hero, features, pricing). Read-only, bounded, and
// never the .tract file.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { isLandingFile } from "../core/started.ts";

const SKIP = new Set(["node_modules", ".git", "dist", "build", ".next", "out", "coverage", ".turbo", ".vercel", ".cache", "vendor"]);
const MAX_BYTES = 200_000;

const read = (path: string): string | null => {
  try {
    const s = statSync(path);
    return s.isFile() && s.size <= MAX_BYTES ? readFileSync(path, "utf8") : null;
  } catch {
    return null; // unreadable: as if it weren't there
  }
};

export interface StartFiles {
  readme: { path: string; text: string } | null;
  landing: { path: string; text: string }[];
}

export const startFiles = (dir: string, max = 24): StartFiles => {
  const name = ["README.md", "readme.md", "Readme.md", "README.markdown", "README"].find((f) => read(join(dir, f)) !== null);
  const readme = name ? { path: name, text: read(join(dir, name)) ?? "" } : null;
  const landing: StartFiles["landing"] = [];
  const walk = (at: string, depth: number) => {
    if (depth > 6 || landing.length >= max) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (landing.length >= max) return;
      if (e.isDirectory()) {
        if (!SKIP.has(e.name) && !e.name.startsWith(".")) walk(join(at, e.name), depth + 1);
        continue;
      }
      const path = relative(dir, join(at, e.name)).split("\\").join("/");
      if (!e.isFile() || !isLandingFile(path)) continue;
      const text = read(join(at, e.name));
      if (text !== null) landing.push({ path, text });
    }
  };
  walk(dir, 0);
  return { readme, landing };
};
